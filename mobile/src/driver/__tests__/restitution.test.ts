import { EntityCache } from '@/offline/cache'
import { MediaStore } from '@/offline/media'
import { OutboxIssues } from '@/offline/outboxIssues'
import { SyncEngine } from '@/offline/syncEngine'
import { FakeServer } from '@/offline/testing/fakeServer'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { driverDb, restitutionRow } from '@/testing/driverDb'

import { RESTITUTE, RestitutionCommands } from '../restitution/commands'
import { RestitutionRepository } from '../restitution/repository'

const OK = { condition: 'ok', reason: null, photos: [] }

async function setup(rows = [restitutionRow('SP1', 'X-1'), restitutionRow('SP2', 'X-2')]) {
  const driver = await driverDb(openNodeDb())
  const cache = new EntityCache(driver.db)
  await driver.db.transaction((tx) => cache.applyRows(tx, { truckRestitutions: rows }, 'driver'))
  const repository = new RestitutionRepository(driver.db)
  const commands = new RestitutionCommands(driver.db)
  return { ...driver, cache, repository, commands, view: async () => repository.view(), line: async (id: string) => (await repository.view()).lines.find((entry) => entry.id === id)! }
}

describe('colis à restituer', () => {
  it('liste l’instantané du périmètre chauffeur, avec les états et motifs servis par `settings.returns`', async () => {
    const { view } = await setup()

    const { lines, codes } = await view()

    expect(lines.map((line) => [line.barcode, line.tourNumber, line.state])).toEqual([['X-1', 'T-ANCIENNE', null], ['X-2', 'T-ANCIENNE', null]])
    expect(codes.conditions.map((condition) => condition.code)).toEqual(['ok', 'damaged'])
  })

  it('n’est servi qu’au périmètre chauffeur : une ligne ailleurs n’est jamais lue', async () => {
    const { db, cache, view } = await setup([])
    await db.transaction((tx) => cache.applyRows(tx, { truckRestitutions: [restitutionRow('SP9', 'X-9')] }, 'depot:D1'))

    expect((await view()).lines).toEqual([])
  })

  it('l’instantané remplace la liste, et l’empreinte inchangée la garde', async () => {
    const { db, cache, view } = await setup()

    expect(cache.withoutSnapshots({ truckRestitutions: [] })).toEqual({})
    await db.transaction((tx) => cache.applyRows(tx, { truckRestitutions: [restitutionRow('SP2', 'X-2')] }, 'driver'))

    expect((await view()).lines.map((line) => line.id)).toEqual(['SP2'])
  })

  it('un scan désigne le colis ; inconnu, en double ou déjà restitué : signalé, rien d’écrit', async () => {
    const { repository, commands, view, outbox, line } = await setup([restitutionRow('SP1', 'X-1'), restitutionRow('SP2', 'X-2'), restitutionRow('SP3', 'DOUBLE'), restitutionRow('SP4', 'double ')])

    expect(repository.find(await view(), ' x-1 ')).toMatchObject({ kind: 'ok', line: { id: 'SP1' } })
    expect(repository.find(await view(), 'INCONNU')).toEqual({ kind: 'unknown' })
    expect(repository.find(await view(), 'double')).toEqual({ kind: 'ambiguous' })
    expect(repository.find(await view(), '')).toEqual({ kind: 'unknown' })
    expect(await outbox.counts()).toMatchObject({ pending: 0 })

    await commands.restitute(await view(), await line('SP1'), OK)
    expect(repository.find(await view(), 'X-1')).toMatchObject({ kind: 'already', line: { id: 'SP1' } })
  })
})

describe('restituer', () => {
  it('écrit l’opération du contrat avec ses photos, en attente d’envoi, sans rien confirmer', async () => {
    const { db, commands, view, line, outbox } = await setup()

    const id = await commands.restitute(await view(), await line('SP1'), { condition: 'damaged', reason: ' Carton ouvert ', photos: [{ sha256: 'sha-1', path: 'p1.enc' }, { sha256: 'sha-2', path: 'p2.enc' }] })

    const [operation] = await outbox.nextBatch(5).then(() => outbox.ofTypes(undefined, [RESTITUTE], ['pending']))
    expect(RESTITUTE).toBe('tour.package.restitute')
    expect(operation).toMatchObject({ operationId: id, type: 'tour.package.restitute', status: 'pending', payload: { tourId: 'T-OLD', servicePackageId: 'SP1', condition: 'damaged', reason: 'Carton ouvert', photoSha256s: ['sha-1', 'sha-2'] } })
    expect(await db.first('SELECT target_type, target_id FROM outbox WHERE operation_id = ?', [id])).toEqual({ target_type: 'tour', target_id: 'T-OLD' })
    expect((await new MediaStore(db).pending()).map((media) => media.operationId)).toEqual([id, id])
    expect((await line('SP1')).state).toEqual({ kind: 'pending', operationId: id, condition: 'damaged', reason: 'Carton ouvert' })
    // Le cache n'est pas touché : seule la réponse du serveur le changera.
    expect((await line('SP1')).status).toBe('loaded')
  })

  it('exige un état connu, le motif quand l’état l’exige, 5 photos au plus', async () => {
    const { commands, view, line } = await setup()
    const row = await line('SP1')

    await expect(commands.restitute(await view(), row, { condition: 'inconnu', reason: null, photos: [] })).rejects.toThrow('état')
    await expect(commands.restitute(await view(), row, { condition: 'damaged', reason: '  ', photos: [] })).rejects.toThrow('motif')
    await expect(commands.restitute(await view(), row, { condition: 'ok', reason: null, photos: Array.from({ length: 6 }, (_, i) => ({ sha256: `s${i}`, path: 'p' })) })).rejects.toThrow('5 photos')
  })

  it('double appui : la même opération, sans doublon', async () => {
    const { commands, view, line, outbox } = await setup()
    const row = await line('SP1')

    const [first, second] = await Promise.all([commands.restitute(await view(), row, OK), commands.restitute(await view(), row, OK)])

    expect(second).toBe(first)
    expect(await outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('accusée par le serveur : envoyée en attendant que la ligne parte de l’instantané, jamais avant', async () => {
    const { commands, view, line, outbox } = await setup()
    const id = await commands.restitute(await view(), await line('SP1'), OK)

    await outbox.record([{ operationId: id, result: 'accepted' }])

    expect((await line('SP1')).state).toEqual({ kind: 'sent', operationId: id })
    expect(await commands.restitute(await view(), await line('SP1'), OK)).toBe(id)
  })

  it('un conflit ou un refus se voit sur le colis et dans « à traiter », avec de quoi le reconnaître, et peut se refaire', async () => {
    const { db, cache, commands, view, line, outbox } = await setup()
    const id = await commands.restitute(await view(), await line('SP1'), OK)
    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Colis rechargé par un autre chauffeur.', current: { status: 'loaded' } }])

    expect((await line('SP1')).state).toEqual({ kind: 'refused', operationId: id, message: 'Colis rechargé par un autre chauffeur.' })
    // Le serveur a retiré la ligne depuis : l'opération reste lisible.
    await db.transaction((tx) => cache.applyRows(tx, { truckRestitutions: [restitutionRow('SP2', 'X-2')] }, 'driver'))
    const [issue] = await new OutboxIssues(db).list()
    expect(issue).toMatchObject({ operationId: id, status: 'conflict', type: RESTITUTE, context: { parcel: 'X-1', tour: 'T-ANCIENNE' }, message: 'Colis rechargé par un autre chauffeur.' })
  })

  it('un nouveau geste tranche le conflit précédent ; un nouveau refus remplace l’ancien', async () => {
    const { commands, view, line, outbox } = await setup()
    const first = await commands.restitute(await view(), await line('SP1'), OK)
    await outbox.record([{ operationId: first, result: 'conflict', code: 'conflict' }])

    const second = await commands.restitute(await view(), await line('SP1'), OK)

    expect(second).not.toBe(first)
    expect(await outbox.counts()).toMatchObject({ conflict: 0, resolved: 1, pending: 1 })
    expect((await line('SP1')).state).toMatchObject({ kind: 'pending', operationId: second })
  })

  it('rechargé après une ancienne restitution acceptée : un nouveau cycle, restituable à nouveau', async () => {
    const { db, cache, commands, view, line, outbox } = await setup()
    const old = await commands.restitute(await view(), await line('SP1'), OK)
    await outbox.record([{ operationId: old, result: 'accepted' }])
    await db.run("UPDATE outbox SET occurred_at = '2026-10-01T08:00:00.000Z' WHERE operation_id = ?", [old])
    await db.transaction((tx) => cache.applyRows(tx, { truckRestitutions: [restitutionRow('SP1', 'X-1', { loadedAt: '2026-11-02T08:00:00Z' })] }, 'driver'))

    expect((await line('SP1')).state).toBeNull()
    expect(await commands.restitute(await view(), await line('SP1'), OK)).not.toBe(old)
  })

  it('de bout en bout : la photo part avant l’opération, le serveur accepte, la ligne quitte l’appareil au passage suivant', async () => {
    const { db, commands, view, line, outbox } = await setup()
    const server = new FakeServer()
    const id = await commands.restitute(await view(), await line('SP1'), { condition: 'ok', reason: null, photos: [{ sha256: 'sha-1', path: 'p1.enc' }] })
    server.catalog.set('driver', { truckRestitutions: [restitutionRow('SP2', 'X-2')] })
    const engine = new SyncEngine({ db, transport: server, scopes: () => ['driver'] })

    await engine.run()

    expect(server.media.has('sha-1')).toBe(true)
    expect(server.applied.map((operation) => operation.operationId)).toEqual([id])
    expect(await outbox.counts()).toMatchObject({ accepted: 1, pending: 0 })
    expect((await view()).lines.map((row) => row.id)).toEqual(['SP2'])
  })
})
