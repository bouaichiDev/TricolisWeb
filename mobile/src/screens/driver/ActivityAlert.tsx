import { activityAnomaly } from '@/driver/activities/anomaly'
import { elapsedMs, formatMinutes, localDay, startOfDay } from '@/driver/activities/time'
import type { ActivitySettings, ActivityView } from '@/driver/activities/types'
import { formatDate } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Banner } from '@/ui'

const text = fr.activities

function message(view: ActivityView, settings: ActivitySettings, now: Date): string | null {
  const anomaly = activityAnomaly(view, settings, now)
  if (anomaly === null) return null
  if (anomaly === 'open_overnight') {
    const started = new Date(view.start)
    return text.openOvernight(view.label, localDay(started) === localDay(startOfDay(now, -1)) ? text.sinceYesterday : text.sinceDate(formatDate(view.start)))
  }
  const duration = formatMinutes(elapsedMs(view, now) / 60_000)
  return view.end === null ? text.longBreakOpen(view.label, duration) : text.longBreakClosed(view.label, duration)
}

/** L'alerte d'une pause anormale : elle informe et ne bloque rien ; seul un responsable corrige une heure. */
export function ActivityAlert({ view, settings, now }: { view: ActivityView; settings: ActivitySettings; now: Date }) {
  const alert = message(view, settings, now)
  return alert === null ? null : <Banner tone="warning" message={alert} testID={`activity-alert-${view.activityId}`} />
}
