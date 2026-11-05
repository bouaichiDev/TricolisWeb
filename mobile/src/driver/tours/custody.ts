export type Custody = 'transfer' | 'stranded'

/**
 * Ce que le serveur dit d'un colis chargé par le chauffeur précédent (`tourPackages.custody`, `TruckCustody`) :
 * `transfer`, même camion, le scan du nouveau chauffeur est le transfert ; `stranded`, resté chez le précédent :
 * il ne se charge, ne se livre ni ne se décharge ici, et n'entre dans aucun compte. Absent : un colis ordinaire.
 */
export function custodyOf(line: object): Custody | null {
  const { custody } = line as { custody?: unknown }
  return custody === 'transfer' || custody === 'stranded' ? custody : null
}

export const isStranded = (line: object) => custodyOf(line) === 'stranded'
