/**
 * Toutes les heures affichées passent ici. Le serveur et l'API parlent UTC ;
 * l'écran parle le fuseau de l'organisation (`organizationTimeZone`) s'il est connu,
 * sinon celui de l'appareil. Une date pure
 * (`AAAA-MM-JJ` : date de tournée, jour de synthèse) ne désigne aucun instant :
 * elle ne passe jamais par un fuseau.
 *
 * Le format est écrit ici plutôt que confié à `toLocale*` : il reste le même
 * partout, y compris si le moteur JS de l'appareil gère mal le français.
 * `Intl` ne sert qu'à connaître l'heure dans le fuseau ; s'il échoue (moteur sans
 * ce fuseau), on retombe sur l'appareil au lieu de planter un écran.
 */
interface Parts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
}

const NONE = '—'
const pad = (value: number) => String(value).padStart(2, '0')

let zone: string | null = null
let formatter: Intl.DateTimeFormat | null = null

/** Le fuseau servi ; absent, inconnu ou illisible : celui de l'appareil. */
export function setDisplayTimeZone(value: unknown): void {
  zone = null
  formatter = null
  if (typeof value !== 'string' || value === '') return
  try {
    formatter = new Intl.DateTimeFormat('en-GB', { timeZone: value, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    zone = value
  } catch {
    formatter = null
  }
}

function partsOf(at: Date): Parts {
  if (formatter !== null) {
    try {
      const found = Object.fromEntries(formatter.formatToParts(at).map((part) => [part.type, Number(part.value)]))
      // Certains moteurs écrivent minuit « 24 » malgré `h23`.
      return { year: found.year, month: found.month, day: found.day, hour: found.hour % 24, minute: found.minute }
    } catch {
      // Le moteur ne sait pas : l'heure de l'appareil, plutôt qu'un écran en erreur.
    }
  }
  return { year: at.getFullYear(), month: at.getMonth() + 1, day: at.getDate(), hour: at.getHours(), minute: at.getMinutes() }
}

const dateText = ({ year, month, day }: Pick<Parts, 'year' | 'month' | 'day'>) => `${pad(day)}/${pad(month)}/${year}`
const timeText = ({ hour, minute }: Parts) => `${pad(hour)}:${pad(minute)}`

function formatInstant(iso: string, format: (parts: Parts) => string): string {
  const at = new Date(iso)
  return Number.isNaN(at.getTime()) ? NONE : format(partsOf(at))
}

/** L'heure d'un instant ISO, « 08:05 ». */
export const formatTime = (iso: string) => formatInstant(iso, timeText)

/** La date d'un instant ISO, « 04/11/2026 ». */
export const formatDate = (iso: string) => formatInstant(iso, dateText)

/** La date et l'heure d'un instant ISO, « 04/11/2026 08:05 ». */
export const formatDateTime = (iso: string) => formatInstant(iso, (parts) => `${dateText(parts)} ${timeText(parts)}`)

/**
 * Une heure planifiée (`planned*`) : saisie comme une heure du lieu et rendue telle quelle par
 * l'API, avec un `+00:00` qui n'en fait pas un instant. On lit ses chiffres, sans fuseau.
 */
export function formatWallTime(iso: string): string {
  const found = /T(\d{2}):(\d{2})/.exec(iso)
  return found === null ? NONE : `${found[1]}:${found[2]}`
}

/** Une date pure, sans aucun fuseau : « 2026-11-04 » s'affiche le 04/11/2026 partout. */
export function formatPlainDate(date: string | null | undefined): string {
  if (date === null || date === undefined) return ''
  const found = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  return found === null ? date : `${found[3]}/${found[2]}/${found[1]}`
}

/** Le jour d'un instant, `AAAA-MM-JJ`. */
export function dayOf(at: Date): string {
  const { year, month, day } = partsOf(at)
  return `${year}-${pad(month)}-${pad(day)}`
}

/** L'écart du fuseau à cet instant, en millisecondes. */
function offsetAt(instant: number): number {
  const { year, month, day, hour, minute } = partsOf(new Date(instant))
  return Date.UTC(year, month - 1, day, hour, minute) - Math.floor(instant / 60_000) * 60_000
}

/** Le début du jour d'un instant, décalé de `days` jours. */
export function startOfZoneDay(at: Date, days = 0): Date {
  if (zone === null) return new Date(at.getFullYear(), at.getMonth(), at.getDate() + days)
  const { year, month, day } = partsOf(at)
  const midnight = Date.UTC(year, month - 1, day + days)
  const guess = midnight - offsetAt(midnight)
  // Un changement d'heure entre les deux : l'écart vrai est celui de la réponse, pas celui de la question.
  return new Date(midnight - offsetAt(guess))
}
