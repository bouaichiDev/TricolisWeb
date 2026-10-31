import { StockCommands } from '@/depot/stock/commands'
import { StockRepository } from '@/depot/stock/repository'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'

export const stockPackage = (barcode: string, extra: Record<string, unknown> = {}) => ({
  id: `K${barcode}`, barcode, reference: `REF-${barcode}`, description: 'Armoire PAX', quantity: 1, weight: 12.5, status: 'draft', packageType: 'Carton', groupingType: null,
  order: { id: 'O1', number: 'CMD-42', customer: { code: 'ikea', name: 'IKEA' } }, reception: { id: 'R1', displayNumber: 'IKEA-45879' },
  locationId: null, locationCode: null, content: [{ name: 'Armoire PAX', articleCode: 'PAX-1', quantity: 1 }], updatedAt: '2026-10-31T08:00:00Z',
  ...extra,
})

/** Le stock du dépôt D1 en cache : deux colis (B-1 non rangé, B-2 en A-02), deux emplacements ; un colis F-1 du dépôt D2. */
export async function stockDb(db: Db = openNodeDb()) {
  await migrate(db)
  const cache = new EntityCache(db)
  await db.transaction(async (tx) => {
    await cache.applyRows(tx, {
      packages: [stockPackage('B-1'), stockPackage('B-2', { locationId: 'L2', locationCode: 'A-02' })],
      stockLocations: [
        { id: 'L1', depotId: 'D1', code: 'A-01', barcode: 'LOC-A01', zone: 'A', aisle: null, rack: null, level: null },
        { id: 'L2', depotId: 'D1', code: 'A-02', barcode: 'LOC-A02', zone: 'A', aisle: null, rack: null, level: null },
      ],
    }, 'depot:D1')
    await cache.applyRows(tx, { packages: [stockPackage('F-1')] }, 'depot:D2')
  })
  const repository = new StockRepository(db)
  return { db, repository, commands: new StockCommands(db), outbox: new Outbox(db), view: async (id: string) => (await repository.detail(id))! }
}
