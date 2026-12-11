import type { ReturnCodes, TruckLine } from './types'

export type TruckLineStage = 'device' | 'server' | 'depot'

/** Un colis au retour : un geste attend l'envoi (appareil), déchargé pour le serveur, confirmé quand le dépôt l'a repris. Rien encore à dire : `null`. */
export function truckLineStage(line: Pick<TruckLine, 'shown' | 'pending'>, codes: Pick<ReturnCodes, 'unloaded' | 'returned' | 'known'>): TruckLineStage | null {
  if (line.pending) return 'device'
  if (!codes.known) return null
  if (line.shown === codes.returned) return 'depot'
  return line.shown === codes.unloaded ? 'server' : null
}
