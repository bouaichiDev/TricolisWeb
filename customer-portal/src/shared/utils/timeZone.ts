/**
 * Le fuseau d'affichage : celui de l'organisation, servi par l'API, jamais celui du navigateur.
 *
 * Le serveur et la base vivent en UTC. Un poste réglé ailleurs doit lire les mêmes heures que
 * le dépôt : à Casablanca, UTC+1 sauf pendant le Ramadan, c'est le fuseau qui décide, aucun
 * décalage n'est écrit ici. Fichier identique dans les trois applications web.
 */
export const DEFAULT_TIME_ZONE = 'Africa/Casablanca'

let current = DEFAULT_TIME_ZONE

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/
/** Une heure murale, sans décalage : l'heure du lieu, à montrer telle quelle. */
const WALL_CLOCK = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/

function isTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone })

    return true
  } catch {
    return false
  }
}

/** Posé à la lecture du profil ; un fuseau absent ou illisible retombe sur le fuseau par défaut. */
export function setDisplayTimeZone(zone: string | null | undefined): void {
  current = zone && isTimeZone(zone) ? zone : DEFAULT_TIME_ZONE
}

export function displayTimeZone(): string {
  return current
}

const formatters = new Map<string, Intl.DateTimeFormat>()

/** Construire un formateur coûte cher, et une liste en demande des centaines. */
function formatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = `${locale}|${JSON.stringify(options)}`
  let found = formatters.get(key)
  if (!found) {
    found = new Intl.DateTimeFormat(locale, options)
    formatters.set(key, found)
  }

  return found
}

/**
 * Formate une valeur de l'API. Un instant passe au fuseau de l'organisation. Une date pure
 * (`AAAA-MM-JJ`) est un jour du calendrier, une heure sans décalage une heure murale : ni l'une ni
 * l'autre ne se décalent, quel que soit le fuseau. Vide ou illisible : `null`.
 */
export function formatMoment(value: string | null | undefined, locale: string, options: Intl.DateTimeFormatOptions): string | null {
  if (!value) return null

  const fixed = DATE_ONLY.test(value) || WALL_CLOCK.test(value)
  const date = new Date(fixed ? `${value.replace(' ', 'T')}${value.length === 10 ? 'T00:00:00' : ''}Z` : value)
  if (Number.isNaN(date.getTime())) return null

  return formatter(locale, { ...options, timeZone: fixed ? 'UTC' : current }).format(date)
}

/**
 * Une heure planifiée, saisie comme heure du lieu et stockée telle quelle : l'API la rend avec un
 * suffixe UTC (`08:00:00+00:00`), mais c'est bien 08:00 au dépôt. On lit donc les chiffres, sans conversion.
 */
export function formatWallClock(value: string | null | undefined, locale: string, options: Intl.DateTimeFormatOptions): string | null {
  return formatMoment(value ? value.slice(0, 19) : value, locale, options)
}

const pad = (value: number) => String(value).padStart(2, '0')

/** Les chiffres de cet instant dans le fuseau, à la seconde. */
function zoned(at: Date): { year: number; month: number; day: number; hour: number; minute: number; second: number } {
  const parts = formatter('en-US', {
    timeZone: current, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(at)
  const read = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find((part) => part.type === type)?.value)

  return { year: read('year'), month: read('month'), day: read('day'), hour: read('hour'), minute: read('minute'), second: read('second') }
}

/** Le jour de cet instant dans l'organisation, `AAAA-MM-JJ`. */
export function organizationDay(at: Date = new Date()): string {
  const { year, month, day } = zoned(at)

  return `${year}-${pad(month)}-${pad(day)}`
}

/** Un jour `AAAA-MM-JJ` décalé, sans passer par un fuseau. */
export function shiftDay(day: string, days: number): string {
  const at = new Date(`${day}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() + days)

  return at.toISOString().slice(0, 10)
}

/** Un instant ISO pour un champ `datetime-local`, à l'heure de l'organisation. Vide s'il manque. */
export function toOrganizationInput(iso: string | null | undefined): string {
  if (!iso) return ''
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return ''
  const { hour, minute } = zoned(at)

  return `${organizationDay(at)}T${pad(hour)}:${pad(minute)}`
}

function offsetAt(instant: number): number {
  const { year, month, day, hour, minute, second } = zoned(new Date(instant))

  return Date.UTC(year, month - 1, day, hour, minute, second) - Math.floor(instant / 1000) * 1000
}

/**
 * La valeur d'un champ `datetime-local`, lue à l'heure de l'organisation, en instant ISO UTC. Une heure
 * qui n'existe pas (le trou d'un changement d'heure) passe après le trou ; une heure repliée, la seconde.
 */
export function fromOrganizationInput(value: string): string {
  const wall = Date.parse(`${value.length === 16 ? `${value}:00` : value}Z`)

  return new Date(wall - offsetAt(wall - offsetAt(wall))).toISOString()
}
