import { elapsedMs, localDay } from './time'
import type { ActivitySettings, ActivityView } from './types'

export type ActivityAnomaly = 'long_break' | 'open_overnight'

/**
 * L'anomalie d'une activité, calculée sur l'appareil comme le serveur le fait
 * (`ActivityAnomaly`), hors ligne compris : une alerte, jamais une correction. Le
 * seuil et les codes viennent des référentiels en cache.
 *
 * `open_overnight` : encore ouverte, commencée un jour précédent (jour de
 * l'appareil, comme le résumé) et depuis au moins la durée d'une pause complète,
 * pour la pause et les autres types exclusifs : cinq minutes à cheval sur minuit
 * ne sont pas un oubli.
 * `long_break` : une pause dont la durée, ou le temps écoulé, dépasse
 * `longBreakMinutes` ; pas l'attente, dont la longueur est un fait du terrain.
 * Une activité close et corrigée a été relue : plus d'anomalie ; encore ouverte,
 * elle reste signalée.
 */
export function activityAnomaly(view: ActivityView, settings: ActivitySettings, now: Date): ActivityAnomaly | null {
  const isBreak = view.type === settings.break
  if ((view.corrected && view.end !== null) || (!isBreak && !view.exclusive)) return null
  const complete = (settings.breaks?.durationMinutes ?? 0) * 60_000
  if (view.end === null && localDay(new Date(view.start)) < localDay(now) && elapsedMs(view, now) >= complete) return 'open_overnight'
  if (!isBreak || settings.longBreakMinutes === null) return null
  return elapsedMs(view, now) > settings.longBreakMinutes * 60_000 ? 'long_break' : null
}
