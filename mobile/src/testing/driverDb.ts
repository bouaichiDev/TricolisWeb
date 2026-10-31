import { DriverCommands } from '@/driver/tours/commands'
import { DriverRepository } from '@/driver/tours/repository'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { tourLine } from './toursDb'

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
    }, 'driver')
    await cache.saveReferential(tx, {
      statuses: [
        { source: 'order_service_package', code: 'pending', label: 'À préparer', position: 10, requiresReason: false },
        { source: 'order_service_package', code: 'prepared', label: 'Prêt', position: 20, requiresReason: false },
        { source: 'order_service_package', code: 'loaded', label: 'Chargé', position: 50, requiresReason: false },
      ],
      transitions: [],
      settings: { loading: { ready: 'prepared', loaded: 'loaded' } },
    })
  })
  const repository = new DriverRepository(db)
  return { db, repository, commands: new DriverCommands(db), outbox: new Outbox(db), view: async (id = 'T1') => (await repository.detail(id))! }
}
