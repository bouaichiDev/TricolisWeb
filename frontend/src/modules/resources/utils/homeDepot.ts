/** Sentinelle du choix « aucun » : Radix refuse une option de valeur vide. */
export const NO_HOME_DEPOT = 'none'

/** Valeur du formulaire vers la charge utile : « aucun » devient `null`. */
export const homeDepotValue = (value: string): string | null => (value === NO_HOME_DEPOT ? null : value)
