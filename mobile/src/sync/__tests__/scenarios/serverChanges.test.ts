import { FakeServer } from '@/offline/testing/fakeServer'
import type { OutgoingOperation } from '@/offline/transport'
import { driverSettings, fieldDevice } from '@/testing/fieldDevice'
import { tourLine } from '@/testing/toursDb'

const DEPOT = 'depot:D1'
const pkg = (id: string) => ({ id, barcode: `B-${id}`, reference: null, description: null, quantity: 1, weight: 1, status: 'in_stock', packageType: 'Colis', groupingType: null, order: { id: 'O', number: 'CMD', customer: { code: null, name: 'IKEA' } }, reception: null, locationId: 'L1', locationCode: 'A-01', content: [], updatedAt: '2026-10-31T08:00:00Z' })

describe('scénario : tournée réaffectée pendant une coupure', () => {
  it('ce qui a été fait hors ligne reste : refusé, visible avec ses données ; les fichiers sont gardés ; rien de perdu en silence', async () => {
    const server = new FakeServer()
    server.settings = driverSettings
    server.catalog.set('driver', {
      tours: [{ id: 'T1', number: 'T-MOI', date: '2026-11-02', depotId: 'D1', status: 'in_progress', actualStartAt: '2026-11-02T07:00:00Z' }],
      tourPackages: [tourLine('OSP1', 'T1', 'B-1', { preparation: 'loaded' })],
      tourStops: [{ id: 'S-T1', tourId: 'T1', sequence: 1, status: 'pending', can: { arrive: true, complete: false, skip: false }, address: { name: 'Mme Dupont' }, services: [{ id: 'SV1', name: 'Livraison', contacts: [] }] }],
    })
    const device = await fieldDevice(server)
    await device.engine.run()
    device.network.online = false

    // Le chauffeur livre hors ligne et fait signer.
    const stop = async () => (await device.delivery.repository.stop('T1', 'S-T1'))!
    await device.delivery.commands.arrive(await stop())
    await device.delivery.commands.deliver(await stop(), (await stop()).lines[0], 'delivered', null)
    device.disk.files.set('camera/sig.png', new TextEncoder().encode('signature'))
    const signature = await device.secure.keep('camera/sig.png', 'png')
    const proof = await device.delivery.commands.proof(await stop(), (await stop()).services[0], { recipientName: 'Anne Dupont', signerInformed: true, signature, photos: [] })

    // Pendant ce temps, le back-office réaffecte la tournée : le serveur ne la sert plus et refuse tout ce qui la vise.
    server.catalog.set('driver', { tours: [], tourPackages: [], tourStops: [] })
    server.snapshotEtag = 'E2'
    server.judge = (operation: OutgoingOperation) => (operation.target?.id === 'T1' ? { result: 'rejected', code: 'not_found', message: 'Tournée introuvable.' } : null)
    device.network.online = true
    await device.engine.run()

    // La tournée a quitté l'appareil.
    expect(await device.driver.repository.detail('T1')).toBeNull()
    // Chaque geste reste, lisible sans la tournée : le colis, la tournée, le destinataire, la signature.
    const issues = await device.issues.list()
    expect(issues).toHaveLength(3)
    const refusedProof = issues.find((issue) => issue.operationId === proof)!
    expect(refusedProof).toMatchObject({ status: 'rejected', message: 'Tournée introuvable.', context: { tour: 'T-MOI', stop: 1 }, payload: { recipientName: 'Anne Dupont' }, media: [{ sha256: signature.sha256 }], dismissible: false })
    expect(issues.find((issue) => issue.type === 'tour.package.deliver')).toMatchObject({ context: { parcel: 'B-1', tour: 'T-MOI' }, payload: { status: 'delivered' } })
    expect(device.disk.files.has(signature.path)).toBe(true)
    expect(device.disk.deleted).toEqual([])
    expect(await device.issues.atRisk()).toEqual({ operations: 3, media: 1 })
    device.close()
  })
})

describe('scénario : permissions changées', () => {
  it('un dépôt retiré quitte le cache, sa file reste, et le refus du serveur reste visible', async () => {
    const server = new FakeServer()
    server.catalog.set(DEPOT, { packages: [pkg('K1')], stockLocations: [{ id: 'L2', depotId: 'D1', code: 'B-02', barcode: 'B-02' }] })
    server.catalog.set('depot:D2', { packages: [pkg('K2')] })
    const device = await fieldDevice(server, { scopes: [DEPOT, 'depot:D2'] })
    await device.engine.run()
    device.network.online = false
    const [found] = await device.stock.repository.findPackages('D1', 'B-K1')
    await device.stock.commands.store('D1', found, (await device.stock.repository.findLocation('D1', 'B-02'))!)

    // Le dépôt D1 est retiré au compte pendant la coupure.
    device.state.scopes = ['depot:D2']
    server.judge = (operation: OutgoingOperation) => (operation.payload.depotId === 'D1' ? { result: 'rejected', code: 'forbidden', message: 'Ce dépôt ne vous est plus ouvert.' } : null)
    device.network.online = true
    await device.engine.run()

    expect(await device.cache.get('package', 'K1', '%')).toBeNull()
    expect(await device.cache.get('package', 'K2', '%')).not.toBeNull()
    expect(await device.issues.list()).toMatchObject([{ message: 'Ce dépôt ne vous est plus ouvert.', context: { parcel: 'B-K1' }, payload: { locationCode: 'B-02' } }])
    device.close()
  })
})

describe('scénario : suppression côté serveur', () => {
  it('colis supprimé pendant une longue absence : 410, retrait au retéléchargement, l’opération en attente reste et part', async () => {
    const server = new FakeServer()
    server.catalog.set(DEPOT, { packages: [pkg('K1'), pkg('K2')], stockLocations: [{ id: 'L2', depotId: 'D1', code: 'B-02', barcode: 'B-02' }] })
    const device = await fieldDevice(server, { scopes: [DEPOT] })
    await device.engine.run()
    device.network.online = false
    const [found] = await device.stock.repository.findPackages('D1', 'B-K2')
    await device.stock.commands.store('D1', found, (await device.stock.repository.findLocation('D1', 'B-02'))!)

    server.catalog.set(DEPOT, { packages: [pkg('K1')], stockLocations: [{ id: 'L2', depotId: 'D1', code: 'B-02', barcode: 'B-02' }] })
    server.resyncRequired.add(DEPOT)
    server.judge = () => ({ result: 'rejected', code: 'not_found', message: 'Colis introuvable.' })
    device.network.online = true
    await device.engine.run()

    expect((await device.stock.repository.search('D1')).map((row) => row.id)).toEqual(['K1'])
    expect(server.applied).toEqual([])
    expect(await device.issues.list()).toMatchObject([{ code: 'not_found', context: { parcel: 'B-K2' } }])
    expect(server.bootstrapCalls).toBe(2)
    device.close()
  })

  it('une coupure pendant le retéléchargement ne retire rien : tout reste à l’écran jusqu’à la fin complète', async () => {
    const server = new FakeServer()
    server.catalog.set(DEPOT, { packages: [pkg('K1'), pkg('K2')] })
    const device = await fieldDevice(server, { scopes: [DEPOT] })
    await device.engine.run()

    server.bootstrapPages = [{ packages: [pkg('K1')] }, { packages: [] }]
    server.failBootstrapPage = 1
    server.resyncRequired.add(DEPOT)
    expect((await device.engine.run()).error).toBe('network')

    expect((await device.stock.repository.search('D1')).map((row) => row.id)).toEqual(['K1', 'K2'])
    device.close()
  })
})
