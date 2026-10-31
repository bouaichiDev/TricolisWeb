import { EntityCache } from '@/offline/cache'
import { stockDb as setup, stockPackage } from '@/testing/stockDb'

describe('stock du dépôt sur l’appareil', () => {
  it('recherche un colis par code, référence, commande ou client, dans le seul dépôt', async () => {
    const { repository } = await setup()

    expect((await repository.search('D1', 'b 1')).map((pkg) => pkg.barcode)).toEqual(['B-1'])
    expect((await repository.search('D1', 'cmd-42')).map((pkg) => pkg.barcode)).toEqual(['B-1', 'B-2'])
    expect(await repository.search('D1', 'F-1')).toEqual([])
    expect(await repository.findPackages('D1', 'f-1')).toEqual([])
    expect((await repository.findPackages('D1', ' b-2 ')).map((pkg) => pkg.id)).toEqual(['KB-2'])
  })

  it('rend tous les colis d’un code-barres en double, pour ne jamais en choisir un au hasard', async () => {
    const { db, repository } = await setup()
    await db.transaction((tx) => new EntityCache(db).applyRows(tx, { packages: [stockPackage('B-1', { id: 'KB-1-BIS' })] }, 'depot:D1'))

    expect((await repository.findPackages('D1', 'B-1')).map((pkg) => pkg.id)).toEqual(['KB-1', 'KB-1-BIS'])
  })

  it('retrouve un emplacement par code-barres ou par code', async () => {
    const { repository } = await setup()

    expect((await repository.findLocation('D1', 'loc-a01'))?.id).toBe('L1')
    expect((await repository.findLocation('D1', 'A-02'))?.id).toBe('L2')
    expect(await repository.findLocation('D1', 'Z-99')).toBeNull()
  })

  it('range hors ligne : en attente, sur l’emplacement vu, enchaîné au rangement précédent', async () => {
    const { repository, commands, outbox, view } = await setup()
    const [l1, l2] = [(await repository.findLocation('D1', 'A-01'))!, (await repository.findLocation('D1', 'A-02'))!]

    const first = await commands.store('D1', await view('KB-1'), l1)
    expect((await view('KB-1')).local).toMatchObject({ kind: 'pending', locationCode: 'A-01' })
    expect((await view('KB-1')).locationId).toBeNull()

    await commands.store('D1', await view('KB-1'), l2)
    const [, second] = await outbox.nextBatch(5)

    expect(second).toMatchObject({ type: 'package.store', dependsOn: [first], payload: { depotId: 'D1', packageId: 'KB-1', locationId: 'L2', expectedLocationId: 'L1' } })
  })

  it('montre un conflit d’emplacement, et repart de l’emplacement serveur', async () => {
    const { repository, commands, outbox, view } = await setup()
    const l1 = (await repository.findLocation('D1', 'A-01'))!
    const id = await commands.store('D1', await view('KB-1'), l1)
    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Ce colis a été rangé ailleurs entre-temps.', current: { locationId: 'L2', locationCode: 'A-02' } }])

    expect((await view('KB-1')).local).toMatchObject({ kind: 'conflict', proposedCode: 'A-01', server: { locationCode: 'A-02' } })

    await commands.store('D1', await view('KB-1'), l1)
    const [again] = await outbox.nextBatch(5)
    expect(again.payload.expectedLocationId).toBe('L2')
    expect(await outbox.counts()).toMatchObject({ pending: 1, conflict: 0, resolved: 1 })
  })

  it('montre le rangement accepté avant que les changements redescendent', async () => {
    const { repository, commands, outbox, view } = await setup()
    const id = await commands.store('D1', await view('KB-1'), (await repository.findLocation('D1', 'A-01'))!)

    await outbox.record([{ operationId: id, result: 'accepted', data: { id: 'KB-1', locationId: 'L1', locationCode: 'A-01', updatedAt: '2026-10-31T09:00:00Z' } }])

    expect(await view('KB-1')).toMatchObject({ locationCode: 'A-01', local: null })
  })
})
