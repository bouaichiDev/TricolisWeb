import type { LineGroup, ReturnLineView, ReturnView } from './types'

const ORDER: LineGroup[] = ['toConfirm', 'discrepancies', 'confirmed']

export type ReturnItem =
  | { kind: 'group'; key: LineGroup; count: number }
  | { kind: 'line'; line: ReturnLineView }

/** Les colis du retour à plat, chaque groupe suivi de ses colis : une seule liste virtualisée, même longue. */
export function returnItems(view: Pick<ReturnView, 'groups'>): ReturnItem[] {
  return ORDER.flatMap((key): ReturnItem[] => {
    const lines = view.groups[key]
    return lines.length === 0 ? [] : [{ kind: 'group', key, count: lines.length }, ...lines.map((line): ReturnItem => ({ kind: 'line', line }))]
  })
}

type TruckView = Pick<ReturnView, 'tourStatus' | 'submittedAt' | 'reconciledAt'> & { codes: Pick<ReturnView['codes'], 'terminalTourStatuses'> }

/**
 * Le camion n'est pas rentré : la tournée continue, sans déclaration ni clôture. Le serveur cache alors ce qui y est
 * chargé (`TourDeparture::truckNotExpected`, qui juge aussi sur des données que l'appareil n'a pas) : ceci ne sert qu'à
 * choisir un message, jamais à décider d'une écriture.
 */
export const truckStillOut = (view: TruckView) => view.submittedAt === null && view.reconciledAt === null && !view.codes.terminalTourStatuses.includes(view.tourStatus)

export type UnknownScan = 'inTruck' | 'otherTour' | 'maybeInTruck' | 'unknown'

/** Pourquoi un code n'est pas dans ce retour, du plus sûr au moins sûr. */
export function unknownScan({ loadedHere, elsewhere, stillOut }: { loadedHere: boolean; elsewhere: readonly string[]; stillOut: boolean }): UnknownScan {
  if (loadedHere) return 'inTruck'
  if (elsewhere.length > 0) return 'otherTour'
  return stillOut ? 'maybeInTruck' : 'unknown'
}
