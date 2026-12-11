import { DepotReturnCommands } from '@/depot/returns/commands'
import { DepotReturnRepository } from '@/depot/returns/repository'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { returnSettings } from './driverDb'

const AT = '2026-10-31T17:00:00Z'

/** Un colis du retour (`ReturnRows::line`) : pas scanné, pas confirmé, sauf mention. */
export const returnLine = (id: string, barcode: string, status: string, extra: Record<string, unknown> = {}) => ({
  servicePackageId: id, packageId: `K${barcode}`, barcode, customer: { code: 'ikea', name: 'IKEA' }, orderNumber: 'CMD-42', status,
  unloadCondition: null, unloadReason: null, unloadedAt: null, confirmedAt: null, confirmCondition: null, confirmReason: null, locationCode: null, missing: false,
  ...extra,
})

const scanned = (condition = 'ok') => ({ unloadCondition: condition, unloadedAt: AT })
const confirmed = (condition = 'ok') => ({ confirmedAt: '2026-10-31T18:00:00Z', confirmCondition: condition, confirmReason: condition === 'ok' ? null : 'Coin abîmé' })

/** Les retours servis au dépôt D1 (`tourReturns`) : la liste entière. */
export const depotReturnRows = () => [
  {
    id: 'T5', tourNumber: 'T-RETOUR', tourDate: '2026-10-31', tourStatus: 'in_progress', actualStartAt: '2026-10-31T06:10:00Z', closable: true, driverName: 'Marc', vehicle: 'VD 123',
    submittedAt: '2026-10-31T17:30:00Z', submissionReason: 'R-3 oublié dans le camion', reconciledAt: null, version: 2,
    lines: [
      returnLine('OSP51', 'R-1', 'unloaded', scanned()),
      returnLine('OSP52', 'R-2', 'unloaded', scanned()),
      returnLine('OSP53', 'R-3', 'refused'),
      returnLine('OSP54', 'R-4', 'returned', { ...scanned(), ...confirmed(), locationCode: 'A-01' }),
      returnLine('OSP55', 'R-5', 'returned', { ...scanned(), ...confirmed('damaged') }),
    ],
  },
  {
    id: 'T6', tourNumber: 'T-ENCOURS', tourDate: '2026-11-01', tourStatus: 'in_progress', actualStartAt: '2026-11-01T06:10:00Z', closable: false, driverName: null, vehicle: null,
    submittedAt: null, submissionReason: null, reconciledAt: null, version: null,
    lines: [returnLine('OSP61', 'R-9', 'loaded')],
  },
]

/**
 * Le dépôt D1 en cache : le retour T-RETOUR, déchargement déclaré — R-1 et
 * R-2 déchargés à confirmer, R-3 refusé jamais scanné, R-4 retourné, R-5
 * retourné endommagé (écart) ; le retour T-ENCOURS, chauffeur encore en
 * tournée — R-9 chargé ; deux emplacements ; les codes servis.
 */
export async function depotReturnsDb(db: Db = openNodeDb()) {
  await migrate(db)
  const cache = new EntityCache(db)
  await db.transaction(async (tx) => {
    await cache.applyRows(tx, {
      tourReturns: depotReturnRows(),
      stockLocations: [
        { id: 'L1', depotId: 'D1', code: 'A-01', barcode: 'LOC-A01', zone: null },
        { id: 'L2', depotId: 'D1', code: 'B-02', barcode: null, zone: null },
      ],
    }, 'depot:D1')
    await cache.saveReferential(tx, {
      statuses: [
        { source: 'order_service_package', code: 'loaded', label: 'Chargé', position: 50, requiresReason: false },
        { source: 'order_service_package', code: 'refused', label: 'Refusé', position: 70, requiresReason: true },
        { source: 'order_service_package', code: 'not_delivered', label: 'Non livré', position: 75, requiresReason: true },
        { source: 'order_service_package', code: 'unloaded', label: 'Déchargé, à confirmer', position: 80, requiresReason: false },
        { source: 'order_service_package', code: 'returned', label: 'Retourné au dépôt', position: 90, requiresReason: false },
      ],
      transitions: [],
      settings: {
        preparation: { pending: 'pending', ready: 'prepared' }, loading: { ready: 'prepared', loaded: 'loaded' },
        departure: { target: 'in_progress' }, delivery: { delivered: 'delivered' }, returns: returnSettings,
      },
    })
  })
  const repository = new DepotReturnRepository(db)
  return {
    db, cache, repository, commands: new DepotReturnCommands(db), outbox: new Outbox(db),
    view: async (id = 'T5') => (await repository.detail(id))!,
  }
}
