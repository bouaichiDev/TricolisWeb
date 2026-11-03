import { EntityCache } from '../cache'
import { MediaStore } from '../media'
import { migrate } from '../migrations'
import { MAX_RETRIES, Outbox } from '../outbox'
import { OutboxIssues } from '../outboxIssues'
import { openNodeDb } from '../testing/nodeDb'

async function setup() {
  const db = openNodeDb()
  await migrate(db)
  const cache = new EntityCache(db)
  await db.transaction(async (tx) => {
    await cache.applyRows(tx, {
      tours: [{ id: 'T1', number: 'T-MOI' }],
      tourPackages: [{ id: 'OSP1', tourId: 'T1', package: { barcode: 'B-1' }, order: { number: 'CMD-1', customer: { name: 'IKEA' } }, stop: { sequence: 3 }, preparation: 'loaded' }],
      tourStops: [{ id: 'S1', tourId: 'T1', sequence: 3 }],
      receptions: [{ id: 'R1', displayNumber: 'IKEA-45' }],
      receptionPackages: [{ id: 'P1', receptionId: 'R1', barcode: 'RB-1' }],
      packages: [{ id: 'K1', barcode: 'K-1', locationCode: 'A-01' }],
    }, 'driver')
  })
  const outbox = new Outbox(db)
  return { db, cache, outbox, media: new MediaStore(db), issues: new OutboxIssues(db) }
}

const LOAD = { type: 'tour.package.load', target: { type: 'tour', id: 'T1' }, payload: { tourId: 'T1', servicePackageId: 'OSP1', status: 'loaded' } }

describe('le contexte lisible d’une opération', () => {
  it('garde colis, commande, tournée et arrêt dès l’écriture, même si l’entité quitte ensuite l’appareil', async () => {
    const { db, cache, outbox, issues } = await setup()
    const id = await outbox.enqueue(undefined, { ...LOAD, payload: { ...LOAD.payload, stopId: 'S1' } })
    await outbox.record([{ operationId: id, result: 'rejected', code: 'not_found', message: 'Tournée introuvable.' }])

    await db.transaction((tx) => cache.dropScope(tx, 'driver'))

    expect((await issues.list())[0]).toMatchObject({
      operationId: id, type: 'tour.package.load', status: 'rejected', message: 'Tournée introuvable.',
      context: { parcel: 'B-1', order: 'CMD-1', customer: 'IKEA', tour: 'T-MOI', stop: 3 },
    })
  })

  it.each([
    ['réception', { type: 'reception.package.check', target: { type: 'reception', id: 'R1' }, payload: { receptionId: 'R1', receptionPackageId: 'P1' } }, { parcel: 'RB-1', reception: 'IKEA-45' }],
    ['colis du dépôt', { type: 'package.store', target: { type: 'package', id: 'K1' }, payload: { packageId: 'K1', locationCode: 'B-02' } }, { parcel: 'K-1' }],
    ['sans entité connue', { type: 'device.heartbeat', payload: {} }, {}],
  ])('%s', async (_label, operation, context) => {
    const { outbox, issues } = await setup()
    const id = await outbox.enqueue(undefined, operation)
    await outbox.record([{ operationId: id, result: 'rejected', code: 'invalid' }])

    expect((await issues.list())[0].context).toEqual(context)
  })

  it('une ancienne opération sans contexte le retrouve dans le cache', async () => {
    const { db, outbox, issues } = await setup()
    const id = await outbox.enqueue(undefined, LOAD)
    await db.run('UPDATE outbox SET context = NULL')
    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict' }])

    expect((await issues.list())[0].context).toMatchObject({ parcel: 'B-1', tour: 'T-MOI' })
  })
})

describe('les opérations à traiter', () => {
  it('liste tous les conflits et refus, sans plafond, avec valeurs serveur et locales, sans les opérations envoyées', async () => {
    const { outbox, issues } = await setup()
    for (let i = 0; i < 120; i++) {
      const id = await outbox.enqueue(undefined, LOAD)
      await outbox.record([i % 2 === 0
        ? { operationId: id, result: 'conflict', code: 'conflict', message: 'Pas prêt.', current: { preparation: 'pending' } }
        : { operationId: id, result: 'rejected', code: 'invalid', message: 'Non.' }])
    }
    const sent = await outbox.enqueue(undefined, LOAD)
    await outbox.record([{ operationId: sent, result: 'accepted' }])

    const list = await issues.list()

    expect(list).toHaveLength(120)
    expect(list.find((issue) => issue.status === 'conflict')).toMatchObject({ current: { preparation: 'pending' }, payload: { status: 'loaded' } })
  })

  it('une preuve refusée garde sa charge et ses fichiers, et ne se classe pas', async () => {
    const { outbox, media, issues } = await setup()
    const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', target: { type: 'tour', id: 'T1' }, payload: { tourId: 'T1', recipientName: 'Anne' } })
    await media.add(undefined, { sha256: 'sig', path: 'docs/media/sig.png.enc', operationId: id })
    await outbox.record([{ operationId: id, result: 'rejected', code: 'invalid', message: 'Non.' }])

    const [issue] = await issues.list()

    expect(issue).toMatchObject({ payload: { recipientName: 'Anne' }, media: [{ sha256: 'sig', path: 'docs/media/sig.png.enc' }], dismissible: false })
    await issues.dismiss(id)
    expect(await issues.list()).toHaveLength(1)
  })

  it('un refus sans fichier se classe ; un conflit se tranche', async () => {
    const { outbox, issues } = await setup()
    const refused = await outbox.enqueue(undefined, LOAD)
    await outbox.record([{ operationId: refused, result: 'rejected', code: 'invalid' }])
    const conflict = await outbox.enqueue(undefined, LOAD)
    await outbox.record([{ operationId: conflict, result: 'conflict', code: 'conflict' }])

    await issues.dismiss(refused)
    await issues.dismiss(conflict)

    expect(await issues.list()).toEqual([])
    expect(await outbox.counts()).toMatchObject({ resolved: 2 })
  })

  it('ce qui attend à l’écart de la file se relance à la main', async () => {
    const { outbox, issues } = await setup()
    const id = await outbox.enqueue(undefined, LOAD)
    for (let i = 0; i < MAX_RETRIES; i++) await outbox.record([{ operationId: id, result: 'retry', code: 'server_error' }])

    expect((await issues.list()).map((issue) => [issue.operationId, issue.status])).toEqual([[id, 'pending']])
    expect(await outbox.nextBatch(5)).toEqual([])

    await issues.retryNow(id)

    expect(await issues.list()).toEqual([])
    expect((await outbox.nextBatch(5)).map((op) => op.operationId)).toEqual([id])
  })

  it('compte ce qu’un changement de compte effacerait', async () => {
    const { outbox, media, issues } = await setup()
    const proof = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
    await media.add(undefined, { sha256: 'a', path: 'a', operationId: proof })
    await media.add(undefined, { sha256: 'b', path: 'b', operationId: proof })
    await outbox.record([{ operationId: proof, result: 'rejected', code: 'invalid' }])
    const conflict = await outbox.enqueue(undefined, LOAD)
    await outbox.record([{ operationId: conflict, result: 'conflict', code: 'conflict' }])

    expect(await issues.atRisk()).toEqual({ operations: 2, media: 2 })
  })
})

describe('le renvoi manuel', () => {
  it('écrit une nouvelle opération, heure d’origine gardée ; l’ancienne ne s’affiche plus', async () => {
    const { db, outbox, issues } = await setup()
    const id = await outbox.enqueue(undefined, LOAD)
    await db.run("UPDATE outbox SET occurred_at = '2026-10-01T08:00:00.000Z' WHERE operation_id = ?", [id])
    await outbox.record([{ operationId: id, result: 'rejected', code: 'too_many_retries' }])

    const fresh = await issues.resend(id)

    const [next] = await outbox.nextBatch(5)
    expect(fresh).not.toBe(id)
    expect(next).toMatchObject({ operationId: fresh, type: LOAD.type, payload: LOAD.payload, occurredAtDevice: '2026-10-01T08:00:00.000Z' })
    expect(await issues.list()).toEqual([])
    expect(await outbox.counts()).toMatchObject({ pending: 1, resolved: 1 })
  })

  it('reprend ses fichiers (à renvoyer s’ils n’ont pas de document) et sa descendance rejetée avec elle', async () => {
    const { db, outbox, media, issues } = await setup()
    const check = await outbox.enqueue(undefined, LOAD)
    await media.add(undefined, { sha256: 'lost', path: 'p', operationId: check })
    await media.markMissing('lost')
    await media.add(undefined, { sha256: 'sent', path: 'p', operationId: check })
    await media.markUploaded('sent', 'DOC-1')
    const photo = await outbox.enqueue(undefined, { type: 'photo', target: LOAD.target, payload: { mediaSha256: 'x' }, dependsOn: [check] })
    await outbox.record([{ operationId: check, result: 'rejected', code: 'media_refused' }])
    expect((await issues.list()).find((issue) => issue.operationId === photo)).toMatchObject({ code: 'dependency_failed', resendable: false })

    const fresh = await issues.resend(check)

    expect(await db.all('SELECT sha256, status, attempts FROM media ORDER BY sha256')).toEqual([
      { sha256: 'lost', status: 'pending', attempts: 0 },
      { sha256: 'sent', status: 'uploaded', attempts: 0 },
    ])
    expect((await media.pending()).map((entry) => entry.operationId)).toEqual([fresh])
    await db.run("UPDATE media SET status = 'uploaded'")
    expect((await outbox.nextBatch(5)).map((op) => [op.type, op.dependsOn])).toEqual([[LOAD.type, []], ['photo', [fresh]]])
  })

  it.each([
    ['fichier disparu', { code: 'media_missing' }, {}, false],
    ['version vue dépassée', { code: 'conflict', result: 'conflict' }, { entityVersion: 4 }, false],
    ['état vu dépassé', { code: 'conflict', result: 'conflict' }, { payload: { expectedStatus: 'pending' } }, false],
    ['chargement refusé', { code: 'conflict', result: 'conflict' }, {}, true],
    ['abandon après trop de tentatives', { code: 'too_many_retries' }, {}, true],
    ['fichier illisible', { code: 'media_unreadable' }, {}, true],
  ])('renvoi proposé ou non : %s', async (_label, answer, operation, expected) => {
    const { outbox, issues } = await setup()
    const id = await outbox.enqueue(undefined, { ...LOAD, ...operation })
    await outbox.record([{ operationId: id, result: 'rejected', ...answer } as never])

    expect((await issues.list())[0].resendable).toBe(expected)
  })

  it('une opération tranchée ne retient plus celle qui en dépendait', async () => {
    const { outbox, issues } = await setup()
    const first = await outbox.enqueue(undefined, LOAD)
    const second = await outbox.enqueue(undefined, { ...LOAD, dependsOn: [first] })
    await outbox.record([{ operationId: first, result: 'conflict', code: 'conflict' }])
    await issues.dismiss(first)

    await issues.resend(second)

    expect((await outbox.nextBatch(5))[0].dependsOn).toEqual([])
  })
})
