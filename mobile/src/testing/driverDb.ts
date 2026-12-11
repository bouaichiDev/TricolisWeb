import { ActivityCommands } from '@/driver/activities/commands'
import { ActivityRepository } from '@/driver/activities/repository'
import type { ActivityRow } from '@/driver/activities/types'
import { DeliveryCommands } from '@/driver/delivery/commands'
import { DeliveryRepository } from '@/driver/delivery/repository'
import { RestitutionCommands } from '@/driver/restitution/commands'
import { RestitutionRepository } from '@/driver/restitution/repository'
import { ReturnCommands } from '@/driver/returns/commands'
import { ReturnRepository } from '@/driver/returns/repository'
import { DriverCommands } from '@/driver/tours/commands'
import { DriverRepository } from '@/driver/tours/repository'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { tourLine } from './toursDb'

/** Les réglages du retour servis (`settings.returns`) : endommagé exige un motif. */
export const returnSettings = {
  returnable: ['loaded', 'refused', 'not_delivered'], unloaded: 'unloaded', returned: 'returned',
  terminalTourStatuses: ['completed', 'cancelled'], departedTourStatuses: ['in_progress', 'completed'],
  conditions: [{ code: 'ok', label: 'Bon état', requiresReason: false }, { code: 'damaged', label: 'Endommagé', requiresReason: true }],
}

/** Une ligne de `truckRestitutions`, seulement les champs du contrat : la tournée T-OLD n'est pas servie. */
export const restitutionRow = (servicePackageId: string, barcode: string, extra: Record<string, unknown> = {}) => ({
  id: servicePackageId, servicePackageId, packageId: `K${barcode}`, barcode, tourId: 'T-OLD', tourNumber: 'T-ANCIENNE', loadedAt: '2026-10-31T06:00:00Z', status: 'loaded', ...extra,
})

/** Les types d'activité et la règle de pause servis (`settings.activities`, `settings.breaks`). */
export const activityTypes = [
  { code: 'work', label: 'Service', exclusive: false, role: 'work' },
  { code: 'break', label: 'Pause', exclusive: true, role: 'break' },
  { code: 'waiting', label: 'Attente', exclusive: true, role: null },
]
export const breakSettings = { afterMinutes: 240, durationMinutes: 45 }
export const anomalySettings = { longBreakMinutes: 120 }

/** Une activité servie, officielle et close par défaut. */
export const activityRow = (id: string, type: string, start: string, end: string | null, extra: Partial<ActivityRow> = {}): ActivityRow => ({
  id: `01J${id.toUpperCase().padStart(23, '0')}`, activityId: `00000000-0000-4000-8000-${id.padStart(12, '0')}`, type, tourId: null,
  startedAtDevice: start, startedAt: start, endedAtDevice: end, endedAt: end, officialStart: start, officialEnd: end, timeSource: 'device', clockOffsetSeconds: null,
  durationMinutes: end === null ? null : Math.round((Date.parse(end) - Date.parse(start)) / 60_000), source: 'device', corrected: false, correctionReason: null, version: 1,
  ...extra,
})

/** Le jour de référence des activités, sans changement d'heure autour de lui, et sa veille en heure locale. */
export const ACTIVITY_DAY = '2026-11-04'
export const yesterday = (time: string) => new Date(`2026-11-03T${time}:00`).toISOString()

/** La veille : un service officiel, une pause corrigée par le back-office, une pause jamais terminée. */
export const driverActivityRows = [
  activityRow('a1', 'work', yesterday('07:00'), yesterday('15:00')),
  activityRow('a2', 'break', yesterday('10:00'), yesterday('10:45'), { corrected: true, correctionReason: 'Pause saisie par le bureau', source: 'backoffice', timeSource: 'backoffice', version: 2 }),
  activityRow('a3', 'break', yesterday('16:00'), null),
]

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
 * B-2 encore à préparer, B-3 déjà chargé ; sa tournée T-RETOUR, partie, au
 * retour — R-1 chargé, R-2 refusé, R-3 non livré, R-4 livré, R-5 endommagé à
 * la préparation, R-6 déchargé, R-7 retourné ; ses activités de la veille
 * (`driverActivityRows`, sauf `options.activities`) ; les codes servis.
 */
export async function driverDb(db: Db = openNodeDb(), options: { activities?: ActivityRow[]; now?: () => Date } = {}) {
  await migrate(db)
  const cache = new EntityCache(db)
  await db.transaction(async (tx) => {
    await cache.applyRows(tx, {
      tours: [
        { id: 'T1', number: 'T-MOI', date: '2026-10-31', depotId: 'D1', plannedStartAt: '2026-10-31T07:00:00Z', plannedEndAt: null, status: 'planned', driver: { name: 'Marc' }, vehicle: { registration: 'VD 123' } },
        { id: 'T2', number: 'T-RETOUR', date: '2026-10-31', depotId: 'D1', plannedStartAt: '2026-10-31T06:00:00Z', plannedEndAt: null, actualStartAt: '2026-10-31T06:10:00Z', status: 'in_progress', driver: { name: 'Marc' }, vehicle: { registration: 'VD 123' }, return: null },
      ],
      tourPackages: [
        tourLine('OSP1', 'T1', 'B-1', { preparation: 'prepared' }),
        tourLine('OSP2', 'T1', 'B-2', { preparation: 'pending' }),
        tourLine('OSP3', 'T1', 'B-3', { preparation: 'loaded' }),
        ...(['loaded', 'refused', 'not_delivered', 'delivered', 'damaged', 'unloaded', 'returned'] as const)
          .map((status, index) => tourLine(`OSP2${index + 1}`, 'T2', `R-${index + 1}`, { preparation: status })),
      ],
      tourStops: [driverStop()],
      driverActivities: options.activities ?? driverActivityRows,
    }, 'driver')
    await cache.saveReferential(tx, {
      statuses: [
        { source: 'order_service_package', code: 'pending', label: 'À préparer', position: 10, requiresReason: false },
        { source: 'order_service_package', code: 'prepared', label: 'Prêt', position: 20, requiresReason: false },
        { source: 'order_service_package', code: 'loaded', label: 'Chargé', position: 50, requiresReason: false },
        { source: 'order_service_package', code: 'delivered', label: 'Livré', position: 60, requiresReason: false },
        { source: 'order_service_package', code: 'refused', label: 'Refusé', position: 70, requiresReason: true },
        { source: 'order_service_package', code: 'not_delivered', label: 'Non livré', position: 75, requiresReason: true },
        { source: 'order_service_package', code: 'damaged', label: 'Endommagé', position: 40, requiresReason: true },
        { source: 'order_service_package', code: 'unloaded', label: 'Déchargé, à confirmer', position: 80, requiresReason: false },
        { source: 'order_service_package', code: 'returned', label: 'Retourné au dépôt', position: 90, requiresReason: false },
        { source: 'order_service', code: 'completed', label: 'Terminé', position: 60, requiresReason: false },
        { source: 'order_service', code: 'failed', label: 'Échec', position: 80, requiresReason: true },
        { source: 'tour', code: 'planned', label: 'Planifiée', position: 30, requiresReason: false },
        { source: 'tour', code: 'confirmed', label: 'Confirmée', position: 20, requiresReason: false },
      ],
      transitions: [
        { source: 'tour', from: 'planned', to: 'in_progress' },
        { source: 'tour', from: 'in_progress', to: 'completed' },
        { source: 'order_service', from: 'planned', to: 'failed' },
        { source: 'order_service', from: 'in_progress', to: 'completed' },
      ],
      settings: {
        loading: { ready: 'prepared', loaded: 'loaded' }, departure: { target: 'in_progress' },
        completion: { target: 'completed', allowWithAnomalies: true, requireReason: true, closedStops: ['completed', 'skipped', 'cancelled'], settledServices: ['cancelled', 'invoiced'] },
        claims: { types: [{ code: 'damaged', label: 'Article abîmé' }, { code: 'missing', label: 'Article manquant' }] },
        delivery: { delivered: 'delivered', outcomes: ['delivered', 'refused', 'not_delivered'], serviceOutcomes: ['completed', 'failed', 'customer_no_response'], serviceFinal: ['completed', 'failed', 'customer_no_response'] },
        preparation: { pending: 'pending', ready: 'prepared' },
        returns: returnSettings,
        activities: activityTypes, breaks: breakSettings, anomalies: anomalySettings,
      },
    })
  })
  const repository = new DriverRepository(db)
  const delivery = { repository: new DeliveryRepository(db), commands: new DeliveryCommands(db) }
  const returns = { repository: new ReturnRepository(db), commands: new ReturnCommands(db) }
  const restitutions = { repository: new RestitutionRepository(db), commands: new RestitutionCommands(db) }
  const activities = { repository: new ActivityRepository(db, options.now), commands: new ActivityCommands(db, options.now) }
  return { db, cache, repository, commands: new DriverCommands(db), delivery, returns, restitutions, activities, outbox: new Outbox(db), view: async (id = 'T1') => (await repository.detail(id))! }
}
