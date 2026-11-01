import type { Db } from '@/offline/db'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { driverDb, driverStop } from './driverDb'

/** Les arrêts fermés et services clos de T-RETOUR : ce qui reste à voir, c'est le camion et le retour. */
export const closedStop = (extra: Record<string, unknown> = {}) => driverStop({
  id: 'S-T2', tourId: 'T2', status: 'completed', can: { arrive: false, complete: false, skip: false },
  services: [{ id: 'SV3', number: 'SRV-3', name: 'Livraison', status: 'completed', requestedFrom: null, requestedTo: null, instructions: null, contacts: [], timed: false, execution: null }],
  ...extra,
})

/** Le chauffeur en cache, avec sa tournée T-RETOUR partie, à clôturer, et un seul arrêt terminé. */
export async function completionDb(db: Db = openNodeDb(), options: { now?: () => Date } = {}) {
  const f = await driverDb(db, { activities: [], now: options.now })
  await f.cache.put(undefined, 'tour_stop', closedStop(), 'driver', 'T2')

  const settings = async (patch: (settings: Record<string, unknown>) => void) => {
    const referentials = (await f.cache.referential())!
    patch(referentials.settings)
    await f.db.transaction((tx) => f.cache.saveReferential(tx, referentials))
  }
  const line = (barcode: string, status: string) =>
    f.db.run("UPDATE entities SET data = json_set(data, '$.preparation', ?) WHERE type = 'tour_package' AND json_extract(data, '$.package.barcode') = ?", [status, barcode])
  const tour = (id: string, patch: Record<string, unknown>) =>
    f.db.run("UPDATE entities SET data = json_patch(data, ?) WHERE type = 'tour' AND id = ?", [JSON.stringify(patch), id])
  const view = (id = 'T2') => f.repository.completion(id)
  const summary = async (id = 'T2') => (await view(id)).summary!

  return { ...f, settings, line, tour, completion: view, summary }
}
