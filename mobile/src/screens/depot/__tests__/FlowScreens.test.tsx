import { fireEvent, render, screen } from '@testing-library/react-native'

import { InventoryRepository } from '@/depot/inventory/repository'
import { LocationRepository } from '@/depot/locations/repository'
import { PickupRepository } from '@/depot/pickups/repository'
import { StockCommands } from '@/depot/stock/commands'
import { StockRepository } from '@/depot/stock/repository'
import { TransferRepository } from '@/depot/transfers/repository'
import { EntityCache } from '@/offline/cache'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { fakeServices, profile } from '@/testing/fakeServices'
import { stockPackage } from '@/testing/stockDb'

import { InventoryScreen } from '../flows/InventoryScreen'
import { PickupScreen } from '../flows/PickupScreen'
import { TransferScreen } from '../flows/TransferScreen'

jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }))

const line = (barcode: string, extra: Record<string, unknown> = {}) => ({
  servicePackageId: `S${barcode}`, packageId: `K${barcode}`, barcode, aliases: [], lineStatus: 'pending', handedOver: false, atDepot: true, locationCode: 'A-01', palletReference: null, ...extra,
})

async function setup(permissions: string[]) {
  const db = openNodeDb()
  await migrate(db)
  await db.transaction((tx) => new EntityCache(db).applyRows(tx, {
    packages: [stockPackage('B-1'), stockPackage('B-2'), stockPackage('B-3')],
    stockLocations: [{ id: 'L1', depotId: 'DEP1', code: 'A-01', barcode: 'LOC-A01', zone: 'A', aisle: null, rack: null, level: null }],
    depotPickups: [{ id: 'OS1', orderId: 'O1', orderNumber: 'CMD-1', externalReference: null, customerName: 'IKEA', serviceName: 'Retrait', status: 'planned', contactName: 'Anne Dupont',
      packages: [line('B-1'), line('B-2'), line('B-9', { atDepot: false })] }],
    depotTransfers: [{ id: 'T1', reference: 'TRF-00000001', status: 'preparing', received: false, direction: 'out', fromDepotId: 'DEP1', fromDepotName: 'Paris Nord', toDepotId: 'D2', toDepotName: 'Lyon',
      transport: null, shippedAt: null, receptionIds: [], version: 1, lines: [{ id: 'TL1', packageId: 'KB-1', barcode: 'B-1', aliases: [], status: 'planned', locationCode: 'A-01', arrival: null }] }],
    packageInventories: [{ id: 'INV1', reference: 'INV-00000001', depotId: 'DEP1', scope: 'depot', zoneCode: null, locationId: null, locationCode: null, status: 'open', startedAt: null, scanCount: 0,
      expected: [{ packageId: 'KB-1', barcode: 'B-1', aliases: [], expectedLocationId: 'L1', expectedLocationCode: 'A-01' }, { packageId: 'KB-2', barcode: 'B-2', aliases: [], expectedLocationId: 'L1', expectedLocationCode: 'A-01' }] }],
  }, 'depot:DEP1'))
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ permissions: ['mobile.depot.access', 'receptions.view', ...permissions] }) }],
    stock: { repository: new StockRepository(db), commands: new StockCommands(db) },
    locations: new LocationRepository(db),
    pickups: new PickupRepository(db), transfers: new TransferRepository(db), inventory: new InventoryRepository(db),
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })
  return { services: fake.services, outbox: new Outbox(db) }
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

// Parcours longs (plusieurs scans, une feuille) : de la marge sur une machine chargée.
jest.setTimeout(20000)

describe('écrans des flux du dépôt', () => {
  it('retrait : un colis d’un autre retrait n’est jamais associé ; les scannés partent à la remise, le reste en manquant', async () => {
    const { services } = await setup(['depot_pickups.handover'])
    await render(<AppProvider services={services}><PickupScreen depotId="DEP1" id="OS1" /></AppProvider>)
    await screen.findByText('CMD-1')

    await scan('B-3')
    expect(await screen.findByText('Le colis B-3 n’appartient pas à ce retrait : rien n’est associé.')).toBeOnTheScreen()
    await scan('B-9')
    expect(await screen.findByText('Le colis B-9 n’est pas au stock du dépôt.')).toBeOnTheScreen()
    await scan('B-1')
    await fireEvent.press(await screen.findByTestId('pickup-handover'))
    expect(await screen.findByTestId('handover-partial')).toBeOnTheScreen()
    expect(screen.getByText('Seuls le type de pièce et ses 4 derniers caractères sont gardés : jamais le numéro complet ni une copie.')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('handover-identity-id_card'))
    await fireEvent.changeText(screen.getByTestId('handover-last4'), 'AB123456')
    expect(screen.getByTestId('handover-last4').props.value).toBe('3456')
    await fireEvent.press(screen.getByTestId('handover-save'))
    expect(await screen.findByText('La signature du bénéficiaire est obligatoire.')).toBeOnTheScreen()
  })

  it('transfert : le scan au départ refuse un colis hors transfert, puis charge le colis prévu', async () => {
    const { services, outbox } = await setup(['depot_transfers.manage'])
    await render(<AppProvider services={services}><TransferScreen depotId="DEP1" id="T1" /></AppProvider>)
    await screen.findByText('TRF-00000001')

    await fireEvent.press(screen.getByTestId('transfer-mode-load'))
    await scan('B-2')
    expect(await screen.findByText('Le colis B-2 n’est pas prévu dans ce transfert : passez en « Ajouter » d’abord.')).toBeOnTheScreen()
    await scan('B-1')
    expect(await screen.findByText('Colis B-1 chargé.')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('transfer-mode-add'))
    await scan('B-2')
    const operations = await outbox.nextBatch(10)
    expect(operations.map((operation) => [operation.type, operation.payload.packageId])).toEqual([['depot.transfer.load', 'KB-1'], ['depot.transfer.package', 'KB-2']])
  })

  it('inventaire : l’emplacement scanné situe les colis ; trouvés, inattendus et manquants se comptent sur l’appareil', async () => {
    const { services, outbox } = await setup(['inventory.count'])
    await render(<AppProvider services={services}><InventoryScreen depotId="DEP1" id="INV1" /></AppProvider>)
    await screen.findByText('INV-00000001')

    await scan('LOC-A01')
    expect(await screen.findByText('Emplacement A-01 : scannez ses colis.')).toBeOnTheScreen()
    await scan('B-1')
    await scan('ZZZ-1')
    expect(await screen.findByText('ZZZ-1 n’est pas attendu : gardé comme inattendu.')).toBeOnTheScreen()
    const operations = await outbox.nextBatch(10)
    expect(operations.map((operation) => [operation.payload.code, operation.payload.locationId])).toEqual([['B-1', 'L1'], ['ZZZ-1', 'L1']])
    expect(screen.getByTestId('inventory-missing')).toHaveTextContent(/1/)
  })
})
