import { EntityCache } from '@/offline/cache'
import { tourLine, toursDb as setup } from '@/testing/toursDb'

const line = async (view: Awaited<ReturnType<typeof setup>>['view'], barcode: string) =>
  (await view()).lines.find((entry) => entry.package.barcode === barcode)!

describe('préparation des tournées sur l’appareil', () => {
  it('liste les tournées du dépôt avec leur progression', async () => {
    const { repository } = await setup()

    const tours = await repository.list('D1')

    expect(tours.map((tour) => tour.number)).toEqual(['T-JOUR', 'T-DEMAIN'])
    expect(tours[0].progress).toMatchObject({ total: 3, ready: 0, anomalies: 0, waiting: 0 })
  })

  it('prépare d’un geste : en attente, sur l’état vu, enchaîné à la préparation précédente', async () => {
    const { commands, outbox, view } = await setup()

    const first = await commands.prepare(await view(), await line(view, 'B-1'), 'prepared', null)
    expect((await line(view, 'B-1')).local).toMatchObject({ kind: 'pending', status: 'prepared' })
    expect((await view()).progress).toMatchObject({ ready: 1, waiting: 1 })

    await commands.prepare(await view(), await line(view, 'B-1'), 'damaged', 'Carton éventré')
    const [, second] = await outbox.nextBatch(5)

    expect(second).toMatchObject({ type: 'tour.package.prepare', dependsOn: [first], payload: { tourId: 'T1', servicePackageId: 'OSP1', status: 'damaged', comment: 'Carton éventré', expectedStatus: 'prepared' } })
    expect((await view()).progress).toMatchObject({ ready: 0, anomalies: 1 })
  })

  it('retrouve les lignes d’un code dans la tournée, et la tournée où il est sinon', async () => {
    const { repository, view } = await setup()

    expect((await repository.findLines(await view(), ' b-2 ')).map((entry) => entry.id)).toEqual(['OSP2'])
    expect(await repository.findLines(await view(), 'B-9')).toEqual([])
    expect(await repository.elsewhere('D1', 'B-9', 'T1')).toEqual(['T-DEMAIN'])
  })

  it('montre un conflit, le dernier choix de l’agent, et repart de l’état serveur', async () => {
    const { commands, outbox, view } = await setup()
    const first = await commands.prepare(await view(), await line(view, 'B-3'), 'prepared', null)
    await commands.prepare(await view(), await line(view, 'B-3'), 'missing', 'Introuvable')
    await outbox.record([{ operationId: first, result: 'conflict', code: 'conflict', message: 'Ce colis a déjà été préparé par un autre agent.', current: { preparation: 'damaged' } }])

    expect((await line(view, 'B-3')).local).toMatchObject({ kind: 'conflict', operationId: first, proposed: 'missing', server: { preparation: 'damaged' } })

    await commands.prepare(await view(), await line(view, 'B-3'), 'prepared', null)
    const [again] = await outbox.nextBatch(5)
    expect(again.payload.expectedStatus).toBe('damaged')
  })

  it('montre la préparation acceptée avant que les changements redescendent', async () => {
    const { commands, outbox, view } = await setup()
    const id = await commands.prepare(await view(), await line(view, 'B-1'), 'prepared', null)

    await outbox.record([{ operationId: id, result: 'accepted', data: { id: 'OSP1', preparation: 'prepared', updatedAt: '2026-10-31T09:00:00Z' } }])

    expect(await line(view, 'B-1')).toMatchObject({ preparation: 'prepared', local: null, shown: 'prepared' })
  })

  it('montre sur sa ligne une préparation refusée par le serveur', async () => {
    const { commands, outbox, view } = await setup()
    const id = await commands.prepare(await view(), await line(view, 'B-2'), 'prepared', null)

    await outbox.record([{ operationId: id, result: 'rejected', code: 'not_found', message: 'Ce colis n’est pas (ou plus) dans cette tournée.' }])

    expect((await line(view, 'B-2')).local).toMatchObject({ kind: 'rejected', message: 'Ce colis n’est pas (ou plus) dans cette tournée.' })
  })

  it('ne compte aucune anomalie sans les codes de préparation', async () => {
    const { db, repository } = await setup()
    await db.run("UPDATE referentials SET data = json_set(data, '$.settings', json('{}'))")

    expect((await repository.list('D1'))[0].progress).toMatchObject({ ready: 0, anomalies: 0 })
  })

  it('rattache de nouveau la photo quand l’agent refait une préparation en conflit', async () => {
    const { db, commands, outbox, view } = await setup()
    const first = await commands.prepare(await view(), await line(view, 'B-3'), 'damaged', 'Éventré', { path: 'file:///d.jpg', sha256: 'd'.repeat(64) })
    await outbox.record([{ operationId: first, result: 'conflict', code: 'conflict', current: { preparation: 'missing' } }])

    const again = await commands.prepare(await view(), await line(view, 'B-3'), 'damaged', 'Éventré')

    const photo = (await db.first<{ operation_id: string; depends_on: string }>("SELECT * FROM outbox WHERE type = 'tour.package.photo' AND status = 'pending'"))!
    expect(JSON.parse(photo.depends_on)).toEqual([again])
    expect(await db.first('SELECT operation_id AS op FROM media')).toEqual({ op: photo.operation_id })
  })

  it('compte prêt, pas en anomalie, un colis déjà chargé', async () => {
    const { db, repository } = await setup()
    await db.transaction((tx) => new EntityCache(db).applyRows(tx, { tourPackages: [tourLine('OSP1', 'T1', 'B-1', { preparation: 'loaded' })] }, 'depot:D1'))
    await db.run("UPDATE referentials SET data = json_set(data, '$.settings.loading', json('{\"ready\":\"prepared\",\"loaded\":\"loaded\"}'))")

    expect((await repository.list('D1'))[0].progress).toMatchObject({ ready: 1, anomalies: 0 })
  })
})
