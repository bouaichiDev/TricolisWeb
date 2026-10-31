import { DeliveryCommands } from '@/driver/delivery/commands'
import { DeliveryRepository } from '@/driver/delivery/repository'
import { DriverCommands } from '@/driver/tours/commands'
import { DriverRepository } from '@/driver/tours/repository'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { tourLine } from './toursDb'

/** L'arrêt S-T1 de T-MOI : un service de livraison et un montage chronométré. */
export const driverStop = (extra: Record<string, unknown> = {}) => ({
  id: 'S-T1', tourId: 'T1', sequence: 1, status: 'pending', can: { arrive: true, complete: false, skip: true },
  plannedArrivalAt: '2026-10-31T09:00:00Z', plannedDepartureAt: null, actualArrivalAt: null, actualDepartureAt: null,
  address: { name: 'Mme Dupont', line1: 'Rue du Lac 4', line2: null, floor: '3', postalCode: '1003', city: 'Lausanne', country: 'CH', latitude: null, longitude: null, instructions: 'Code 1234' },
  services: [
    { id: 'SV1', number: 'SRV-1', name: 'Livraison', status: 'planned', requestedFrom: null, requestedTo: null, instructions: null, contacts: [{ name: 'Anne Dupont', phone: '+41 79 000 00 00' }], timed: false, execution: null },
    {
      id: 'SV2', number: 'SRV-2', name: 'Montage', status: 'planned', requestedFrom: null, requestedTo: null, instructions: 'Monter au 3e', contacts: [], timed: true, execution: null,
      articles: [{ orderLineId: 'L1', name: 'Armoire PAX', articleCode: 'PAX', quantity: 2 }, { orderLineId: 'L2', name: 'Lit MALM', articleCode: 'MALM', quantity: 1 }],
    },
  ],
  ...extra,
})

/**
 * Le chauffeur en cache (périmètre `driver`) : sa tournée T-MOI — B-1 prêt,
 * B-2 encore à préparer, B-3 déjà chargé ; les codes de chargement servis.
 */
export async function driverDb(db: Db = openNodeDb()) {
  await migrate(db)
  const cache = new EntityCache(db)
  await db.transaction(async (tx) => {
    await cache.applyRows(tx, {
      tours: [{ id: 'T1', number: 'T-MOI', date: '2026-10-31', depotId: 'D1', plannedStartAt: '2026-10-31T07:00:00Z', plannedEndAt: null, status: 'planned', driver: { name: 'Marc' }, vehicle: { registration: 'VD 123' } }],
      tourPackages: [
        tourLine('OSP1', 'T1', 'B-1', { preparation: 'prepared' }),
        tourLine('OSP2', 'T1', 'B-2', { preparation: 'pending' }),
        tourLine('OSP3', 'T1', 'B-3', { preparation: 'loaded' }),
      ],
      tourStops: [driverStop()],
    }, 'driver')
    await cache.saveReferential(tx, {
      statuses: [
        { source: 'order_service_package', code: 'pending', label: 'À préparer', position: 10, requiresReason: false },
        { source: 'order_service_package', code: 'prepared', label: 'Prêt', position: 20, requiresReason: false },
        { source: 'order_service_package', code: 'loaded', label: 'Chargé', position: 50, requiresReason: false },
        { source: 'order_service_package', code: 'delivered', label: 'Livré', position: 60, requiresReason: false },
        { source: 'order_service_package', code: 'refused', label: 'Refusé', position: 70, requiresReason: true },
        { source: 'order_service', code: 'completed', label: 'Terminé', position: 60, requiresReason: false },
        { source: 'order_service', code: 'failed', label: 'Échec', position: 80, requiresReason: true },
        { source: 'tour', code: 'planned', label: 'Planifiée', position: 30, requiresReason: false },
        { source: 'tour', code: 'confirmed', label: 'Confirmée', position: 20, requiresReason: false },
      ],
      transitions: [
        { source: 'tour', from: 'planned', to: 'in_progress' },
        { source: 'order_service', from: 'planned', to: 'failed' },
        { source: 'order_service', from: 'in_progress', to: 'completed' },
      ],
      settings: {
        loading: { ready: 'prepared', loaded: 'loaded' }, departure: { target: 'in_progress' },
        claims: { types: [{ code: 'damaged', label: 'Article abîmé' }, { code: 'missing', label: 'Article manquant' }] },
        delivery: { delivered: 'delivered', outcomes: ['delivered', 'refused', 'not_delivered'], serviceOutcomes: ['completed', 'failed', 'customer_no_response'] },
      },
    })
  })
  const repository = new DriverRepository(db)
  const delivery = { repository: new DeliveryRepository(db), commands: new DeliveryCommands(db) }
  return { db, repository, commands: new DriverCommands(db), delivery, outbox: new Outbox(db), view: async (id = 'T1') => (await repository.detail(id))! }
}
