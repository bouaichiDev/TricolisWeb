/** Une prestation au-delà n'est plus crédible : c'est la limite que le serveur applique à une durée déclarée (`ServiceExecution`). */
export const LONG_AFTER_MINUTES = 720
/** En deçà, un écart d'horloge entre le début et maintenant est du bruit. */
const FUTURE_GRACE_MS = 60_000
/** Au-delà, l'horloge de l'appareil s'écarte trop du serveur pour qu'on la croie sans le dire. */
export const SKEW_LIMIT_MS = 5 * 60_000

export type ChronoAnomaly = 'future' | 'long' | 'skew'

export interface ChronoReading {
  /** Jamais négatif. */
  seconds: number
  /** « 00:12:34 » ; `--:--:--` quand le temps écoulé ne peut pas être lu. */
  text: string
  anomaly: ChronoAnomaly | null
}

const two = (value: number) => String(value).padStart(2, '0')

/**
 * Le temps écoulé depuis le début enregistré : recalculé à chaque lecture, il survit à une fermeture, à un redémarrage du téléphone, à une journée sans réseau.
 * Les instants sont absolus : changer de fuseau ne le change pas. Quand l'horloge a bougé, on le dit, et on ne corrige rien : la durée officielle reste celle du serveur.
 */
export function chronoReading(startedAt: string, nowMs: number, skewMs: number | null = null): ChronoReading {
  const start = new Date(startedAt).getTime()
  if (Number.isNaN(start)) return { seconds: 0, text: '--:--:--', anomaly: 'future' }
  const elapsed = nowMs - start
  if (elapsed < -FUTURE_GRACE_MS) return { seconds: 0, text: '--:--:--', anomaly: 'future' }

  const seconds = Math.max(0, Math.floor(elapsed / 1000))
  const anomaly = seconds / 60 > LONG_AFTER_MINUTES ? 'long' : skewMs !== null && Math.abs(skewMs) > SKEW_LIMIT_MS ? 'skew' : null

  return { seconds, text: `${two(Math.floor(seconds / 3600))}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`, anomaly }
}
