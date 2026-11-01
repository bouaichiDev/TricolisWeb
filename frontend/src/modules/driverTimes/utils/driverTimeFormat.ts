const pad = (value: number) => String(value).padStart(2, '0')

/** « 4 h 05 », « 4 h », « 45 min ». */
export function formatMinutes(minutes: number): string {
  const total = Math.max(0, Math.round(minutes))
  if (total < 60) return `${total} min`
  return total % 60 === 0 ? `${total / 60} h` : `${Math.floor(total / 60)} h ${pad(total % 60)}`
}

/** La date locale d'un instant, `AAAA-MM-JJ` : celle que saisit un champ `date`. */
export function localDate(at: Date): string {
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`
}

/** La veille d'une date `AAAA-MM-JJ`, sans passer par un fuseau. */
export function previousDay(date: string): string {
  const at = new Date(`${date}T00:00:00Z`)
  at.setUTCDate(at.getUTCDate() - 1)

  return at.toISOString().slice(0, 10)
}

/**
 * Un instant ISO pour un champ `datetime-local`, à l'heure du poste. `slice`
 * sur l'ISO donnerait l'heure UTC, et une correction décalerait les heures.
 */
export function toLocalInput(iso: string | null): string {
  if (iso === null) return ''
  const at = new Date(iso)

  return `${localDate(at)}T${pad(at.getHours())}:${pad(at.getMinutes())}`
}

/** La valeur d'un champ `datetime-local` (heure du poste) pour l'API. */
export function fromLocalInput(value: string): string {
  return new Date(value).toISOString()
}
