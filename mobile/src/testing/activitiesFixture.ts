import type { ActivityRow } from '@/driver/activities/types'
import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { ACTIVITY_DAY, driverDb, yesterday } from './driverDb'

export { yesterday }

/** Une heure locale du jour de référence : les jours suivent le fuseau de l'appareil, les épreuves aussi. */
export const today = (time: string) => new Date(`${ACTIVITY_DAY}T${time}:00`).toISOString()

/** Midi, heure locale, du jour de référence. */
export const NOW = today('12:00')

/**
 * Un chauffeur dont l'horloge de l'appareil se règle (`at`) : par défaut sans
 * activité servie (`driverActivityRows` se demande). `settings` remplace des
 * réglages servis, comme une synchronisation le ferait.
 */
export async function activitiesDb(activities: ActivityRow[] = [], start: string = NOW) {
  let current = new Date(start)
  const clock = () => current
  const driver = await driverDb(openNodeDb(), { activities, now: clock })
  const cache = new EntityCache(driver.db)

  return {
    ...driver, clock,
    at: (iso: string) => { current = new Date(iso) },
    state: () => driver.activities.repository.state(),
    settings: async (patch: Record<string, unknown>) => {
      const referentials = (await cache.referential())!
      await driver.db.transaction((tx) => cache.saveReferential(tx, { ...referentials, settings: { ...referentials.settings, ...patch } }))
    },
    serve: async (rows: ActivityRow[]) => {
      await driver.db.transaction((tx) => cache.applyRows(tx, { driverActivities: rows }, 'driver'))
    },
    cache,
  }
}
