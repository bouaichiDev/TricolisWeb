import { driverDb as setup } from '@/testing/driverDb'

const line = async (view: Awaited<ReturnType<typeof setup>>['view'], barcode: string) =>
  (await view()).lines.find((entry) => entry.package.barcode === barcode)!

describe('chargement du camion sur l’appareil', () => {
  it('liste les tournées du chauffeur avec leur manifeste', async () => {
    const { repository } = await setup()

    const [tour] = await repository.list()

    expect(tour.number).toBe('T-MOI')
    expect(tour.manifest).toMatchObject({ total: 3, loaded: 1, toLoad: 1, notReady: 1, waiting: 0 })
  })

  it('charge un colis prêt : en attente, compté chargé, jamais confirmé localement', async () => {
    const { commands, outbox, view } = await setup()

    await commands.load(await view(), await line(view, 'B-1'))

    expect((await line(view, 'B-1')).preparation).toBe('prepared')
    expect((await view()).manifest).toMatchObject({ loaded: 2, toLoad: 0, waiting: 1 })
    expect((await outbox.nextBatch(5))[0]).toMatchObject({ type: 'tour.package.load', payload: { tourId: 'T1', servicePackageId: 'OSP1', status: 'loaded' } })
  })

  it('part après les chargements en attente, partiellement avec un motif', async () => {
    const { commands, outbox, view } = await setup()
    const loading = await commands.load(await view(), await line(view, 'B-1'))

    await commands.depart(await view(), true, 'B-2 pas prêt')

    const [, depart] = await outbox.nextBatch(5)
    expect(depart).toMatchObject({ type: 'tour.depart', dependsOn: [loading], payload: { tourId: 'T1', partial: true, reason: 'B-2 pas prêt' } })
    expect((await view()).departing).toBe(true)
  })

  it('montre le conflit d’un colis pas encore prêt au serveur', async () => {
    const { commands, outbox, view } = await setup()
    const id = await commands.load(await view(), await line(view, 'B-1'))

    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Ce colis n’est pas prêt.', current: { preparation: 'damaged' } }])

    expect((await line(view, 'B-1')).local).toMatchObject({ kind: 'conflict', proposed: 'loaded', server: { preparation: 'damaged' } })
  })
})
