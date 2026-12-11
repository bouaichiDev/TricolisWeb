import { fromOrganizationInput, organizationDay, toOrganizationInput } from '@/shared/utils/timeZone'

const pad = (value: number) => String(value).padStart(2, '0')

/** « 4 h 05 », « 4 h », « 45 min ». */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  if (total < 60) return `${total} min`
  return total % 60 === 0 ? `${total / 60} h` : `${Math.floor(total / 60)} h ${pad(total % 60)}`
}

/** Le jour d'un instant dans l'organisation, `AAAA-MM-JJ` : celui que saisit un champ `date`. */
export function localDate(at: Date): string {
  return organizationDay(at)
}

/** La veille d'une date `AAAA-MM-JJ`, sans passer par un fuseau. */
export function previousDay(date: string): string {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() - 1)

  return at.toISOString().slice(0, 10)
}

/**
 * Un instant ISO pour un champ `datetime-local`, à l'heure de l'organisation. `slice`
 * sur l'ISO donnerait l'heure UTC, et une correction décalerait les heures.
 */
export function toLocalInput(iso: string | null): string {
  return toOrganizationInput(iso)
}

/** La valeur d'un champ `datetime-local` (heure de l'organisation) pour l'API. */
export function fromLocalInput(value: string): string {
  return fromOrganizationInput(value)
}
