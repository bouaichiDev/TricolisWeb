import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { activityViews, END, lastRefusal, START } from './overlay'
import { activitySettings } from './settings'
import { startOfDay } from './time'
import type { ActivityRow, ActivityState, ServiceTime } from './types'

const SCOPE = 'driver'

interface StopRow {
  [key: string]: unknown
  id: string
  services?: { execution?: { startedAt?: string; durationMinutes?: number | null } | null }[]
}

/** Les prestations exécutées dont le serveur a servi la durée. */
function serviceTimes(stops: StopRow[]): ServiceTime[] {
  return stops.flatMap((stop) => stop.services ?? []).map((service) => service.execution)
    .filter((execution) => typeof execution?.startedAt === 'string' && typeof execution.durationMinutes === 'number')
    .map((execution) => ({ startedAt: execution!.startedAt!, durationMinutes: execution!.durationMinutes! }))
}

/**
 * Les activités du chauffeur lues sur l'appareil : celles servies (depuis la
 * veille, plus les ouvertes), recouvertes des déclarations pas encore
 * accusées ; les réglages et types servis ; les temps de prestation en cache.
 */
export class ActivityRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(db: Db, private readonly now: () => Date = () => new Date()) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async state(): Promise<ActivityState> {
    const settings = activitySettings(await this.cache.referential())
    const rows = await this.cache.inScope<ActivityRow>('driver_activity', SCOPE)
    const operations = await this.outbox.ofTypes(undefined, [START, END], ['pending', 'accepted', 'rejected', 'conflict'])
    const since = startOfDay(this.now(), -1).toISOString()
    const activities = activityViews(rows, operations, settings, since)

    return {
      settings, activities,
      open: activities.filter((view) => view.end === null),
      services: serviceTimes(await this.cache.inScope<StopRow>('tour_stop', SCOPE)),
      refused: lastRefusal(operations.filter((operation) => operation.occurredAt >= since)),
    }
  }
}
