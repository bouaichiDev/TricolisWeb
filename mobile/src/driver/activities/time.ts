import type { ActivityView } from './types'

const pad = (value: number) => String(value).padStart(2, '0')

/** Le jour local d'un instant, `AAAA-MM-JJ` (fuseau de l'appareil). */
export function localDay(at: Date): string {
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

/** Le début du jour local d'un instant, décalé de `days` jours. */
export function startOfDay(at: Date, days = 0): Date {
  return new Date(at.getFullYear(), at.getMonth(), at.getDate() + days)
}

/**
 * Les millisecondes d'une activité (en cours : jusqu'à `now`), à partir de
 * `from` s'il est donné — jamais négatives, même quand l'horloge de l'appareil
 * a mis la fin avant le début.
 */
export function elapsedMs(view: ActivityView, now: Date, from: Date | null = null): number {
  const start = Math.max(Date.parse(view.start), from?.getTime() ?? -Infinity)
  const end = view.end === null ? now.getTime() : Date.parse(view.end)
  return Number.isFinite(start) && Number.isFinite(end) ? Math.max(0, end - start) : 0
}

/**
 * La durée affichée d'une activité, en minutes : l'officielle si le serveur
 * l'a donnée (activité close, sans fin en attente) ; sinon calculée sur
 * l'appareil, provisoire, jamais négative.
 */
export function minutesOf(view: ActivityView, now: Date): number {
  if (!view.provisional && view.officialMinutes !== null) return view.officialMinutes
  return Math.round(elapsedMs(view, now) / 60_000)
}

/** « 4 h 05 », « 4 h », « 45 min ». */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  if (total < 60) return `${total} min`
  return total % 60 === 0 ? `${total / 60} h` : `${Math.floor(total / 60)} h ${pad(total % 60)}`
}

/** L'heure locale d'un instant ISO, « 08:05 ». */
export function formatTime(iso: string): string {
  const at = new Date(iso)
  return Number.isNaN(at.getTime()) ? '—' : `${pad(at.getHours())}:${pad(at.getMinutes())}`
}
