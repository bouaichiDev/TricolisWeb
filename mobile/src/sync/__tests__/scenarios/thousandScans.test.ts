import { FakeServer } from '@/offline/testing/fakeServer'
import { fieldDevice, timed } from '@/testing/fieldDevice'

const SCOPE = 'depot:D1'
const pkg = (i: number) => ({
  id: `K${i}`, barcode: `B-${i}`, reference: `REF-${i}`, description: 'Armoire', quantity: 1, weight: 12.5, status: 'in_stock', packageType: 'Colis', groupingType: null,
  order: { id: `O${i}`, number: `CMD-${i}`, customer: { code: 'ikea', name: 'IKEA' } }, reception: null, locationId: 'L0', locationCode: 'A-00', content: [], updatedAt: '2026-10-31T08:00:00Z',
})

describe('scénario : 1000 vrais scans', () => {
  it('chaque rangement, commande réelle, part une seule fois, dans l’ordre, et l’écran reste juste', async () => {
    const server = new FakeServer()
    server.catalog.set(SCOPE, {
      packages: Array.from({ length: 1000 }, (_, i) => pkg(i)),
      stockLocations: [{ id: 'L1', depotId: 'D1', code: 'B-01', barcode: 'LOC-1', zone: 'B' }],
    })
    const device = await fieldDevice(server, { scopes: [SCOPE] })
    await timed('téléchargement de 1000 colis', () => device.engine.run())
    device.network.online = false

    const location = (await device.stock.repository.findLocation('D1', 'LOC-1'))!
    const written: string[] = []
    await timed('1000 scans : lecture du colis puis écriture (commande réelle), base sur fichier', async () => {
      for (let i = 0; i < 1000; i++) {
        const [found] = await device.stock.repository.findPackages('D1', `B-${i}`)
        written.push(await device.stock.commands.store('D1', found, location))
      }
    })

    expect(await device.outbox.counts()).toMatchObject({ pending: 1000 })
    expect((await device.stock.repository.findPackages('D1', 'B-999'))[0].local).toMatchObject({ kind: 'pending', locationCode: 'B-01' })

    device.network.online = true
    const report = await timed('envoi des 1000 opérations (lots de 200, faux serveur en mémoire)', () => device.engine.run())

    expect(report).toMatchObject({ accepted: 1000, error: null })
    expect(server.pushCalls).toBe(5)
    expect(server.applied.map((op) => op.operationId)).toEqual(written)
    expect(server.applied[0]).toMatchObject({ type: 'package.store', target: { type: 'package', id: 'K0' }, payload: { depotId: 'D1', packageId: 'K0', locationId: 'L1', expectedLocationId: 'L0' } })
    expect(await device.outbox.counts()).toMatchObject({ pending: 0, accepted: 1000, rejected: 0 })
    device.close()
  })

  it('scanner deux fois le même colis enchaîne les opérations : une seule file, un seul ordre', async () => {
    const server = new FakeServer()
    server.catalog.set(SCOPE, { packages: [pkg(1)], stockLocations: [{ id: 'L1', depotId: 'D1', code: 'B-01', barcode: 'LOC-1' }, { id: 'L2', depotId: 'D1', code: 'B-02', barcode: 'LOC-2' }] })
    const device = await fieldDevice(server, { scopes: [SCOPE] })
    await device.engine.run()
    device.network.online = false

    const [first] = await device.stock.repository.findPackages('D1', 'B-1')
    const one = await device.stock.commands.store('D1', first, (await device.stock.repository.findLocation('D1', 'LOC-1'))!)
    const [again] = await device.stock.repository.findPackages('D1', 'B-1')
    await device.stock.commands.store('D1', again, (await device.stock.repository.findLocation('D1', 'LOC-2'))!)

    device.network.online = true
    await device.engine.run()

    expect(server.applied[1]).toMatchObject({ dependsOn: [one], payload: { expectedLocationId: 'L1', locationId: 'L2' } })
    device.close()
  })
})
