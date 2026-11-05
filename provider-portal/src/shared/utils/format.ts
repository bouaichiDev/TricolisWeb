import { formatMoment, formatWallClock } from './timeZone'

const DATE_TIME: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' }

/**
 * Date et heure lisibles dans le fuseau de l'organisation, ou un tiret quand la valeur manque. Une
 * date seule est un jour du calendrier, une heure sans décalage une heure murale : elles ne bougent pas.
 */
export function formatDateTime(value: string | null | undefined): string {
  return formatMoment(value, 'fr-CH', DATE_TIME) ?? '—'
}

/** Date seule, ou un tiret. */
export function formatDate(value: string | null | undefined): string {
  return formatMoment(value, 'fr-CH', { dateStyle: 'medium' }) ?? '—'
}

/** Une heure planifiée, stockée comme heure du lieu : montrée telle quelle (`formatWallClock`). */
export function formatPlannedDateTime(value: string | null | undefined): string {
  return formatWallClock(value, 'fr-CH', DATE_TIME) ?? '—'
}

/** Taille de fichier lisible. */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`

  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`
}
