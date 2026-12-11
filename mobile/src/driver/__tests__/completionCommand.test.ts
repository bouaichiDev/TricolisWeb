import { MediaStore } from '@/offline/media'
import { SyncEngine } from '@/offline/syncEngine'
import { FakeServer } from '@/offline/testing/fakeServer'
import { closedStop, completionDb as setup } from '@/testing/completionDb'

const signature = { path: 'file:///s.png', sha256: 'a'.repeat(64) }
const operationsOf = (f: Awaited<ReturnType<typeof setup>>, statuses: ('pending' | 'accepted' | 'rejected')[] = ['pending']) => f.outbox.forTarget(undefined, { type: 'tour', id: 'T2' }, statuses)
const closure = async (f: Awaited<ReturnType<typeof setup>>) => (await operationsOf(f, ['pending', 'accepted', 'rejected'])).filter((operation) => operation.type === 'tour.complete')
const answered = { id: 'T2', status: 'completed', actualEndAt: '2026-11-01T17:00:00+00:00', returnOnly: true, return: { submittedAt: null, reconciledAt: null } }

describe('clôturer sa tournée hors ligne', () => {
  it('écrit l’opération sur l’appareil : motif, anomalies vues ; la tournée reste « en cours »', async () => {
    const f = await setup()

    const id = await f.commands.complete(await f.completion(), '  Client absent  ')

    expect((await closure(f))[0]).toMatchObject({
      operationId: id, type: 'tour.complete', status: 'pending',
      payload: { tourId: 'T2', reason: 'Client absent', acknowledgedAnomalies: ['on_truck', 'refused', 'return_not_submitted'] },
    })
    expect(await f.view('T2')).toMatchObject({ status: 'in_progress', closing: true })
    expect(await f.completion()).toMatchObject({ state: { kind: 'pending', operationId: id }, offered: false })
  })

  it('exige le motif ; refuse tant qu’un point bloque', async () => {
    const f = await setup()
    await expect(f.commands.complete(await f.completion(), '  ')).rejects.toThrow('Précisez le motif')

    await f.cache.put(undefined, 'tour_stop', closedStop({ status: 'arrived', can: { arrive: false, complete: true, skip: true } }), 'driver', 'T2')
    await expect(f.commands.complete(await f.completion(), 'x')).rejects.toThrow('ne peut pas être clôturée')
    expect(await closure(f)).toEqual([])
  })

  it('ne double jamais la clôture (double appui, écran pas relu)', async () => {
    const f = await setup()
    const view = await f.completion()

    const first = await f.commands.complete(view, 'x')
    const second = await f.commands.complete(view, 'x')

    expect(second).toBe(first)
    expect(await closure(f)).toHaveLength(1)
  })

  it('attend les opérations de la tournée sans en dépendre ; une réclamation ne la retient pas', async () => {
    const f = await setup()
    const stop = (await f.delivery.repository.stop('T2', 'S-T2'))!
    const closed = await f.delivery.commands.closeService(stop, stop.services[0], 'completed', null)
    const claim = await f.delivery.commands.claim(stop, stop.services[0], { claimType: 'damaged', description: 'Abîmé', photos: [] })

    const id = await f.commands.complete(await f.completion(), 'x')
    const outgoing = (await f.outbox.nextBatch(10)).find((operation) => operation.operationId === id)!

    expect(outgoing.waitsFor).toEqual([closed])
    expect(outgoing.waitsFor).not.toContain(claim)
    expect(outgoing.dependsOn).toEqual([])
  })

  it('reste retenue tant que la preuve attend ses médias', async () => {
    const f = await setup()
    const stop = (await f.delivery.repository.stop('T2', 'S-T2'))!
    const proof = await f.delivery.commands.proof(stop, stop.services[0], { recipientName: 'Anne', signerInformed: true, signature, photos: [] })

    const id = await f.commands.complete(await f.completion(), 'x')
    expect((await f.outbox.nextBatch(10)).map((operation) => operation.operationId)).not.toContain(id)

    await new MediaStore(f.db).markUploaded(signature.sha256, 'DOC-1')
    expect((await f.outbox.nextBatch(10)).map((operation) => operation.operationId)).toEqual([proof, id])
  })

  it('une livraison refusée n’emporte pas la clôture : elle part, le serveur tranche', async () => {
    const f = await setup()
    const server = new FakeServer()
    const engine = new SyncEngine({ db: f.db, transport: server, scopes: () => [] })
    const stop = (await f.delivery.repository.stop('T2', 'S-T2'))!
    const refused = await f.delivery.commands.closeService(stop, stop.services[0], 'completed', null)
    const id = await f.commands.complete(await f.completion(), 'x')
    server.rejectFor.add(refused)

    await engine.run()

    expect(server.applied.map((operation) => operation.operationId)).toEqual([id])
    expect(await f.outbox.counts()).toMatchObject({ pending: 0, rejected: 1, accepted: 1 })
  })

  it('montre un refus du serveur et permet de recommencer, sans plus contrôler les anomalies qu’il vient de signaler', async () => {
    const f = await setup()
    const server = new FakeServer()
    const first = await f.commands.complete(await f.completion(), 'x')
    server.rejectFor.add(first)
    await f.outbox.record(await server.push(await f.outbox.nextBatch(5)))

    expect(await f.completion()).toMatchObject({ state: { kind: 'refused', message: 'Refusée par le serveur.' }, offered: true })
    expect(await f.view('T2')).toMatchObject({ status: 'in_progress', closing: false })

    const again = await f.commands.complete(await f.completion(), 'Vérifié')

    expect(again).not.toBe(first)
    expect((await closure(f)).at(-1)).toMatchObject({ status: 'pending', payload: { reason: 'Vérifié', acknowledgedAnomalies: null } })
    expect((await f.completion()).state.kind).toBe('pending')
  })

  it('ne dit la tournée clôturée qu’à l’accusé, et ne rejoue plus rien ensuite', async () => {
    const f = await setup()
    const id = await f.commands.complete(await f.completion(), 'x')
    expect((await f.delivery.repository.stops('T2'))).toHaveLength(1)

    await f.outbox.record([{ operationId: id, result: 'accepted', data: answered }])

    expect(await f.view('T2')).toMatchObject({ status: 'completed', actualEndAt: answered.actualEndAt, returnOnly: true, closing: false })
    expect(await f.completion()).toMatchObject({ state: { kind: 'accepted' }, offered: false })
    expect(await f.delivery.repository.stops('T2')).toEqual([])
    expect((await f.returns.repository.inventory('T2'))!.tour).toMatchObject({ returnOnly: true, return: answered.return })
    expect(await f.commands.complete(await f.completion(), 'x')).toBe(id)
    expect(await closure(f)).toHaveLength(1)
  })

  it('ne recouvre pas un état plus récent servi par le serveur', async () => {
    const f = await setup()
    const id = await f.commands.complete(await f.completion(), 'x')
    await f.outbox.record([{ operationId: id, result: 'accepted', data: answered }])
    const submitted = { submittedAt: '2026-11-01T18:00:00+00:00' }
    await f.tour('T2', { status: 'completed', returnOnly: true, return: submitted })

    expect(await f.view('T2')).toMatchObject({ return: submitted })
  })

  it('reste « clôturée » une fois la tournée sortie de l’appareil : sans retour, le serveur ne la sert plus', async () => {
    const f = await setup()
    const id = await f.commands.complete(await f.completion(), 'x')
    await f.outbox.record([{ operationId: id, result: 'accepted', data: { ...answered, return: null } }])
    await f.db.run("DELETE FROM entities WHERE type = 'tour' AND id = 'T2'")

    expect(await f.completion()).toEqual({ tourId: 'T2', number: null, state: { kind: 'accepted' }, offered: false, summary: null })
  })

  it('ferme les gestes de l’arrêt tant que la clôture attend l’envoi : un geste après elle serait refusé', async () => {
    const f = await setup()
    await f.cache.put(undefined, 'tour_stop', closedStop({ status: 'cancelled', can: { arrive: true, complete: true, skip: true } }), 'driver', 'T2')
    expect((await f.delivery.repository.stop('T2', 'S-T2'))!).toMatchObject({ reached: true, closing: false })

    await f.commands.complete(await f.completion(), 'x')

    expect((await f.delivery.repository.stop('T2', 'S-T2'))!).toMatchObject({ reached: false, closing: true, next: { arrive: false, complete: false, skip: false } })
  })

  it('une activité ouverte n’est pas retenue : ni dépendance, ni fermeture automatique', async () => {
    const f = await setup()
    const id = await f.commands.complete(await f.completion(), 'x')

    expect((await f.outbox.nextBatch(5)).find((operation) => operation.operationId === id)).toMatchObject({ waitsFor: [], dependsOn: [] })
  })
})
