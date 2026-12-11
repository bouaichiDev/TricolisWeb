import { formatPlainDate } from '@/i18n/dates'

/** Ce que le serveur calcule pour la carte d'une tournée (`TourCards`). Absent d'une ligne reçue avant son ajout : tout s'affiche alors comme inconnu. */
export interface TourCardFacts {
  /** La distance de l'itinéraire planifié. Jamais une estimation : sans itinéraire, `null`. */
  distanceMeters: number | null
  /** Du début à la fin planifiés, dans le fuseau de l'organisation : un changement d'heure compte. */
  plannedMinutes: number | null
  /** Le temps de travail saisi, à défaut le temps de conduite calculé. */
  estimatedMinutes: number | null
  weightKg: number | null
  /** `false` : un colis au moins n'a pas de poids, le total est un minimum. */
  weightComplete: boolean
  volumeM3: number | null
  volumeComplete: boolean
  departure: TourDeparture | null
}

export interface TourDeparture {
  name: string | null
  line1: string | null
  postalCode: string | null
  city: string | null
  latitude: number | null
  longitude: number | null
}

export type DurationKind = 'actual' | 'planned' | 'estimated'

const NONE = '—'

interface WallTime { date: string; time: string }

/** Les heures planifiées sont des heures du lieu, rendues telles quelles : on lit leurs chiffres, le changement d'heure ne les déplace pas. */
function wall(iso: string | null | undefined): WallTime | null {
  const found = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(iso ?? '')
  return found === null ? null : { date: found[1], time: found[2] }
}

/** « 04/11/2026 · 08:00 – 17:30 », « 04/11/2026 22:00 → 05/11/2026 06:00 », ou ce qui est connu. `null` : rien du tout. */
export function tourWindow(tour: { date?: string | null; plannedStartAt?: string | null; plannedEndAt?: string | null }): string | null {
  const start = wall(tour.plannedStartAt)
  const end = wall(tour.plannedEndAt)
  if (start !== null && end !== null) {
    return start.date === end.date
      ? `${formatPlainDate(start.date)} · ${start.time} – ${end.time}`
      : `${formatPlainDate(start.date)} ${start.time} → ${formatPlainDate(end.date)} ${end.time}`
  }
  if (start !== null) return `${formatPlainDate(start.date)} · ${start.time}`
  if (end !== null) return `${formatPlainDate(end.date)} · ${end.time}`
  return tour.date ? formatPlainDate(tour.date) : null
}

/** La durée réelle dès que la tournée est finie (vrais instants) ; avant, la durée planifiée, à défaut l'estimation. Jamais l'une pour l'autre. */
export function tourDuration(tour: { actualStartAt?: string | null; actualEndAt?: unknown; card?: TourCardFacts | null; route?: unknown }): { minutes: number; kind: DurationKind } | null {
  if (tour.actualStartAt && typeof tour.actualEndAt === 'string') {
    const minutes = Math.round((new Date(tour.actualEndAt).getTime() - new Date(tour.actualStartAt).getTime()) / 60_000)
    if (minutes >= 0) return { minutes, kind: 'actual' }
  }
  // L'itinéraire calculé (conduite, prestations, attentes, pauses) l'emporte sur la fenêtre saisie par le planificateur.
  const routed = (tour.route as { totalSeconds?: number | null } | null | undefined)?.totalSeconds
  if (routed != null) return { minutes: Math.round(routed / 60), kind: 'estimated' }
  if (tour.card?.plannedMinutes != null) return { minutes: tour.card.plannedMinutes, kind: 'planned' }
  if (tour.card?.estimatedMinutes != null) return { minutes: tour.card.estimatedMinutes, kind: 'estimated' }
  return null
}

const grouped = (text: string) => text.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

function decimal(value: number, digits: number): string {
  const [whole, fraction = ''] = value.toFixed(digits).split('.')
  const kept = fraction.replace(/0+$/, '')
  return kept === '' ? grouped(whole) : `${grouped(whole)},${kept}`
}

export function formatDistance(meters: number | null | undefined): string {
  if (meters == null) return NONE
  const km = meters / 1000
  return `${decimal(km, km < 100 ? 1 : 0)} km`
}

export function formatDuration(minutes: number | null | undefined): string {
  if (minutes == null) return NONE
  if (minutes < 60) return `${minutes} min`
  const rest = minutes % 60
  return rest === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${String(rest).padStart(2, '0')}`
}

/** Un total incomplet est un minimum, et le dit : `≥`. */
export function formatWeight(kg: number | null | undefined, complete = true): string {
  if (kg == null) return NONE
  return `${complete ? '' : '≥ '}${decimal(kg, kg < 100 ? 1 : 0)} kg`
}

export function formatVolume(m3: number | null | undefined, complete = true): string {
  if (m3 == null) return NONE
  return `${complete ? '' : '≥ '}${decimal(m3, 2)} m³`
}

/** L'adresse courte du départ : rue, code postal et ville, ce qui en est connu. */
export function departureAddress(departure: TourDeparture): string | null {
  const city = [departure.postalCode, departure.city].filter(Boolean).join(' ')
  return [departure.line1, city].filter(Boolean).join(', ') || null
}

export function departureNavigationUrl(departure: TourDeparture): string | null {
  const { latitude, longitude } = departure
  if (latitude == null || longitude == null) return null
  return `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`
}
