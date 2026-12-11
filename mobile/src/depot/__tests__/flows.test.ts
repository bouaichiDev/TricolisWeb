import { inventoryProgress } from '@/depot/inventory/progress'
import { INVENTORY_OPEN, INVENTORY_SCAN, INVENTORY_SUBMIT, InventoryRepository } from '@/depot/inventory/repository'
import { PickupRepository } from '@/depot/pickups/repository'
import { PICKUP_HANDOVER, type PickupRow } from '@/depot/pickups/types'
import { TransferRepository } from '@/depot/transfers/repository'
import { TRANSFER_SHIP } from '@/depot/transfers/types'
import { EntityCache } from '@/offline/cache'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'
import { stockDb } from '@/testing/stockDb'

const pkg = (barcode: string, extra: Record<string, unknown> = {}) => ({
  servicePackageId: `S${barcode}`, packageId: `K${barcode}`, barcode, aliases: [] as string[], lineStatus: 'pending', handedOver: false, atDepot: true, locationCode: 'A-01', palletReference: null, ...extra,
})
const pickupRow: PickupRow = {
  id: 'OS1', orderId: 'O1', orderNumber: 'CMD-1', externalReference: 'EXT-9', customerName: 'IKEA', serviceName: 'Retrait', status: 'planned', contactName: 'Anne Dupont',
  packages: [pkg('B-1', { aliases: ['IKEA-001'] }), pkg('B-2')],
}
const signature = { path: 'file:///sig.png', sha256: 'a'.repeat(64) }

async function seeded() {
  const store = await stockDb()
  await store.db.transaction((tx) => new EntityCache(store.db).applyRows(tx, {
    depotPickups: [pickupRow], transferDepots: [{ id: 'D2', name: 'Dépôt Sud' }],
    packageInventories: [{ id: 'INV1', reference: 'INV-00000001', depotId: 'D1', scope: 'zone', zoneCode: 'A', locationId: null, locationCode: null, status: 'open', startedAt: null, scanCount: 0,
      expected: [{ packageId: 'KB-1', barcode: 'B-1', aliases: [], expectedLocationId: 'L1', expectedLocationCode: 'A-01' }, { packageId: 'KB-2', barcode: 'B-2', aliases: [], expectedLocationId: 'L2', expectedLocationCode: 'A-02' }] }],
  }, 'depot:D1'))
  return store
}

describe('retrait client sur l’appareil', () => {
  it('retrouve le retrait par commande, référence ou code associé ; la remise attend ses médias et montre les colis remis', async () => {
    const { db } = await seeded()
    const pickups = new PickupRepository(db)

    expect((await pickups.find('D1', 'cmd-1'))?.id).toBe('OS1')
    expect((await pickups.find('D1', 'IKEA-001'))?.id).toBe('OS1')
    expect(await pickups.find('D1', 'B-9')).toBeNull()

    const pickup = (await pickups.detail('D1', 'OS1'))!
    await pickups.handOver('D1', pickup, { recipientName: 'Anne Dupont', recipientRole: 'customer', identityType: 'id_card', identityLast4: '4821', handed: ['SB-1'], missingReason: 'B-2 introuvable', signature, photos: [], remark: null })
    const [operation] = await new Outbox(db).ofTypes(undefined, [PICKUP_HANDOVER], ['pending'])
    const after = (await pickups.detail('D1', 'OS1'))!

    expect(operation.payload).toMatchObject({ orderServiceId: 'OS1', handed: ['SB-1'], identityLast4: '4821', missingReason: 'B-2 introuvable', signatureSha256: signature.sha256 })
    expect(await new MediaStore(db).pending()).toHaveLength(1)
    expect(after).toMatchObject({ waiting: true })
    expect(after.remaining.map((row) => row.barcode)).toEqual(['B-2'])
  })

  it('refuse sans motif pour les manquants, une pièce au-delà de 4 caractères, aucun colis', async () => {
    const { db } = await seeded()
    const pickups = new PickupRepository(db)
    const pickup = (await pickups.detail('D1', 'OS1'))!
    const base = { recipientName: 'Anne', recipientRole: 'customer' as const, identityType: null, identityLast4: null, missingReason: null, signature, photos: [], remark: null }

    await expect(pickups.handOver('D1', pickup, { ...base, handed: ['SB-1'] })).rejects.toThrow('motif')
    await expect(pickups.handOver('D1', pickup, { ...base, handed: ['SB-1', 'SB-2'], identityType: 'passport', identityLast4: '123456' })).rejects.toThrow('4 derniers')
    await expect(pickups.handOver('D1', pickup, { ...base, handed: [] })).rejects.toThrow('au moins un colis')
  })
})

describe('transfert préparé hors ligne', () => {
  it('crée, ajoute, charge et expédie : les gestes s’enchaînent, l’expédition laisse les colis non chargés', async () => {
    const { db } = await seeded()
    const transfers = new TransferRepository(db)
    const id = await transfers.create('D1', 'D2', 'Camion 12')
    let transfer = (await transfers.detail('D1', id))!
    await transfers.content(transfer, 'KB-1', true)
    await transfers.content(transfer, 'KB-2', true)
    transfer = (await transfers.detail('D1', id))!
    await transfers.load(transfer, transfers.lineOf(transfer, 'B-1')!.packageId, 'scanner')
    transfer = (await transfers.detail('D1', id))!

    expect(transfer).toMatchObject({ local: true, status: 'preparing', toDepotName: 'Dépôt Sud', reference: `TRF-${id.slice(-8).toUpperCase()}` })
    expect(transfer.lines.map((line) => [line.barcode, line.status])).toEqual([['B-1', 'loaded'], ['B-2', 'planned']])

    await transfers.ship(transfer, null)
    const shipped = (await transfers.detail('D1', id))!
    const [ship] = await new Outbox(db).ofTypes(undefined, [TRANSFER_SHIP], ['pending'])
    expect(shipped.status).toBe('shipped')
    expect(shipped.lines.map((line) => line.barcode)).toEqual(['B-1'])
    expect(ship.payload).toMatchObject({ transferId: id, depotId: 'D1' })
  })
})

describe('inventaire sur l’appareil', () => {
  it('compte trouvés, mal rangés, manquants, inattendus et doublons sans jamais deviner un code ambigu', () => {
    const expected = [
      { packageId: 'P1', barcode: 'B-1', aliases: ['DUP'], expectedLocationId: 'L1', expectedLocationCode: 'A-01' },
      { packageId: 'P2', barcode: 'B-2', aliases: ['DUP'], expectedLocationId: 'L2', expectedLocationCode: 'A-02' },
      { packageId: 'P3', barcode: 'B-3', aliases: [], expectedLocationId: 'L2', expectedLocationCode: 'A-02' },
    ]
    const at = (code: string, locationId: string | null) => ({ scanId: code + locationId, code, locationId, locationCode: locationId === 'L1' ? 'A-01' : 'A-02' })
    const progress = inventoryProgress(expected, [at('B-1', 'L1'), at('b-1', 'L1'), at('B-2', 'L1'), at('DUP', 'L1'), at('X-9', 'L2')])

    expect(progress.found.map((row) => row.barcode)).toEqual(['B-1'])
    expect(progress.misplaced).toEqual([expect.objectContaining({ barcode: 'B-2', seenAt: 'A-01' })])
    expect(progress.missing.map((row) => row.barcode)).toEqual(['B-3'])
    expect(progress.unexpected.map((row) => row.code)).toEqual(['DUP', 'X-9'])
    expect(progress.duplicates).toEqual([{ barcode: 'B-1', scans: 2 }])
  })

  it('ouvre, scanne et soumet : un scan dépend de l’ouverture seulement, la soumission attend les scans', async () => {
    const { db } = await seeded()
    const inventory = new InventoryRepository(db)
    const id = await inventory.open('D1', 'zone', 'A', null)
    const local = (await inventory.detail('D1', id))!
    await inventory.scan(local, 'B-1', { id: 'L1', code: 'A-01' }, 'scanner')
    await inventory.scan(local, 'B-2', { id: 'L1', code: 'A-01' }, 'scanner')
    await inventory.submit(local)
    const outbox = new Outbox(db)
    const [open] = await outbox.ofTypes(undefined, [INVENTORY_OPEN], ['pending'])
    const scans = await outbox.ofTypes(undefined, [INVENTORY_SCAN], ['pending'])
    const rows = await db.all<{ type: string; depends_on: string; waits_for: string }>('SELECT type, depends_on, waits_for FROM outbox WHERE type IN (?, ?) ORDER BY seq', [INVENTORY_SCAN, INVENTORY_SUBMIT])

    expect(local).toMatchObject({ local: true, status: 'open' })
    expect(rows.map((row) => JSON.parse(row.depends_on))).toEqual([[open.operationId], [open.operationId], [open.operationId]])
    expect(JSON.parse(rows[2].waits_for)).toEqual(scans.map((scan) => scan.operationId))
    expect((await inventory.detail('D1', id))!.status).toBe('submitted')

    const served = (await inventory.detail('D1', 'INV1'))!
    await inventory.scan(served, 'B-1', { id: 'L1', code: 'A-01' })
    expect((await inventory.detail('D1', 'INV1'))!.progress).toMatchObject({ expected: 2, found: [expect.objectContaining({ barcode: 'B-1' })], missing: [expect.objectContaining({ barcode: 'B-2' })] })
  })
})
