import type { Referentials } from '@/offline/transport'

import type { ActivitySettings, ActivityType, BreakSettings } from './types'

const positive = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0

function types(value: unknown): ActivityType[] {
  if (!Array.isArray(value)) return []
  return value.filter((entry): entry is ActivityType => typeof entry?.code === 'string' && entry.code !== '')
    .map((entry) => ({ code: entry.code, label: typeof entry.label === 'string' && entry.label !== '' ? entry.label : entry.code, exclusive: entry.exclusive === true, role: entry.role === 'work' || entry.role === 'break' ? entry.role : null }))
}

/**
 * Les réglages des activités lus dans les référentiels en cache.
 *
 * Le serveur dit lequel est le service et lequel est la pause (`role`) ; les
 * autres exclusifs sont des attentes. Sans rôle servi (référentiel d'avant
 * cette version, en attendant la prochaine synchronisation), rien n'est
 * deviné : `work` et `break` restent nuls et l'écran le signale.
 */
export function activitySettings(referentials: Referentials | null): ActivitySettings {
  const settings = referentials?.settings ?? {}
  const served = types(settings.activities)
  const breaks = (settings.breaks ?? {}) as Partial<BreakSettings>
  const longBreak = ((settings.anomalies ?? {}) as { longBreakMinutes?: unknown }).longBreakMinutes

  return {
    types: served,
    work: served.find((type) => type.role === 'work')?.code ?? null,
    break: served.find((type) => type.role === 'break')?.code ?? null,
    breaks: positive(breaks.afterMinutes) && positive(breaks.durationMinutes)
      ? { afterMinutes: breaks.afterMinutes!, durationMinutes: breaks.durationMinutes! } : null,
    longBreakMinutes: positive(longBreak) ? (longBreak as number) : null,
  }
}

/** Les types exclusifs autres que la pause : les attentes. */
export const waitingTypes = (settings: ActivitySettings) =>
  settings.types.filter((type) => type.exclusive && type.code !== settings.break)

/** Deux activités se gênent : même type, ou toutes deux exclusives (comme `ActivityTypes::conflict` du serveur). */
export function conflict(settings: ActivitySettings, one: string, other: string): boolean {
  const exclusive = (code: string) => settings.types.find((type) => type.code === code)?.exclusive === true
  return one === other || (exclusive(one) && exclusive(other))
}
