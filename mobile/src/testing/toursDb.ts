import { TourCommands } from '@/depot/tours/commands'
import { TourRepository } from '@/depot/tours/repository'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'

export const tourLine = (id: string, tourId: string, barcode: string, extra: Record<string, unknown> = {}) => ({
  id, tourId, stop: { id: `S-${tourId}`, sequence: 1, name: 'Mme Dupont', city: 'Lausanne' }, service: { id: `SV-${id}`, number: 'SRV-1', name: 'Livraison' },
  order: { number: 'CMD-42', customer: { code: 'ikea', name: 'IKEA' } }, package: { id: `K${barcode}`, barcode, reference: null, weight: 12, length: null, width: null, height: null },
  locationId: 'L1', locationCode: 'A-01', preparation: 'pending', alsoOn: [], updatedAt: '2026-10-31T08:00:00Z',
  ...extra,
})

/**
 * Le dépôt D1 en cache : la tournée T-JOUR (B-1, B-2, B-3), la tournée
 * T-DEMAIN (B-9) ; les référentiels de préparation (manquant et endommagé
 * exigent un commentaire).
 */
export async function toursDb(db: Db = openNodeDb()) {
  await migrate(db)
  const cache = new EntityCache(db)
  await db.transaction(async (tx) => {
    await cache.applyRows(tx, {
      tours: [
        { id: 'T1', number: 'T-JOUR', date: '2026-10-31', depotId: 'D1', plannedStartAt: '2026-10-31T07:00:00Z', plannedEndAt: null, status: 'planned', driver: { name: 'Marc' }, vehicle: { registration: 'VD 123' } },
        { id: 'T2', number: 'T-DEMAIN', date: '2026-11-01', depotId: 'D1', plannedStartAt: null, plannedEndAt: null, status: 'planned', driver: null, vehicle: null },
      ],
      tourPackages: [tourLine('OSP1', 'T1', 'B-1'), tourLine('OSP2', 'T1', 'B-2', { locationId: 'L2', locationCode: 'A-02' }), tourLine('OSP3', 'T1', 'B-3'), tourLine('OSP9', 'T2', 'B-9')],
    }, 'depot:D1')
    await cache.saveReferential(tx, {
      statuses: [
        { source: 'order_service_package', code: 'pending', label: 'À préparer', position: 10, requiresReason: false },
        { source: 'order_service_package', code: 'prepared', label: 'Prêt', position: 20, requiresReason: false },
        { source: 'order_service_package', code: 'missing', label: 'Manquant', position: 30, requiresReason: true },
        { source: 'order_service_package', code: 'damaged', label: 'Endommagé', position: 40, requiresReason: true },
        { source: 'order_service_package', code: 'loaded', label: 'Chargé', position: 50, requiresReason: false },
        { source: 'order_service_package', code: 'unloaded', label: 'Déchargé, à confirmer', position: 80, requiresReason: false },
        { source: 'order_service_package', code: 'returned', label: 'Retourné au dépôt', position: 90, requiresReason: false },
      ],
      transitions: [],
      settings: {
        preparation: { pending: 'pending', ready: 'prepared' },
        prepare: { targets: ['pending', 'prepared', 'missing', 'damaged'], frozenSources: ['loaded', 'unloaded', 'delivered', 'refused', 'not_delivered'] },
      },
    })
  })
  const repository = new TourRepository(db)
  return { db, repository, commands: new TourCommands(db), outbox: new Outbox(db), view: async (id = 'T1') => (await repository.detail(id))! }
}
