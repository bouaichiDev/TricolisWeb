/**
 * La reprise différée d'un fichier : 30 s, 1 min, 2 min… jusqu'à une heure, à ±20 %
 * pour que les appareils d'un même dépôt ne reviennent pas tous ensemble après une panne.
 */
export const DEFAULT_MEDIA_RETRY = { baseMs: 30_000, capMs: 60 * 60_000, jitter: 0.2 }

/** Le temps passé sur les médias dans un passage : au-delà, le reste attend le suivant (un envoi en cours finit, 120 s au plus). */
export const MEDIA_PASS_BUDGET_MS = 3 * 60_000

/** `random` : dans [0, 1], remplacé par une valeur fixe dans les tests. */
export function mediaRetryDelay(failures: number, random: () => number = Math.random): number {
  const { baseMs, capMs, jitter } = DEFAULT_MEDIA_RETRY
  // Passé 2³⁰, la puissance ne sert plus à rien : le plafond décide, sans déborder.
  const exponential = baseMs * 2 ** Math.min(Math.max(failures, 1) - 1, 30)
  return Math.round(Math.min(capMs, exponential * (1 - jitter + 2 * jitter * random())))
}
