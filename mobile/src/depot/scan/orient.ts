import type { DepotAccess } from '../access'

/** Ce que l'appareil sait d'un code (voir `lookup.ts`), sans aucun jugement sur ce qu'il faut en faire. */
export interface ScanMatches {
  location: { id: string; code: string } | null
  packages: { id: string }[]
  receptions: { receptionId: string; number: string; open: boolean; toCheck: boolean }[]
  tours: { tourId: string; number: string; frozen: boolean; loaded: boolean }[]
  returns: { tourId: string; number: string; confirmable: boolean }[]
}

export type ScanDestination =
  | { kind: 'store'; code: string; depotId: string }
  | { kind: 'check'; receptionId: string; number: string; code: string }
  | { kind: 'confirm'; tourId: string; number: string; code: string }
  | { kind: 'prepare'; tourId: string; number: string; depotId: string; code: string }
  | { kind: 'package'; packageId: string; depotId: string }
  | { kind: 'search'; query: string }

export interface ScanOutcome {
  kind: 'location' | 'package' | 'ambiguous' | 'inTruck' | 'handled' | 'unknown'
  code: string
  /** Du geste le plus probable au moins probable ; vide : rien à faire d'ici. */
  destinations: ScanDestination[]
  /** Un seul geste possible : il s'ouvre sans demander. */
  direct: boolean
  locationCode?: string
  /** Les tournées dont le camion porte ce colis. */
  tours?: string[]
}

/** Oriente un code selon ce qu'il est et ce que l'agent peut faire. Ne décide d'aucune écriture : il ne mène qu'à un écran. */
export function orientScan(code: string, depotId: string, found: ScanMatches, access: DepotAccess): ScanOutcome {
  const ambiguous = found.packages.length > 1
  const destinations: ScanDestination[] = [
    ...(found.location && access.store ? [{ kind: 'store' as const, code: found.location.code, depotId }] : []),
    ...(access.check ? found.receptions.filter((entry) => entry.open && entry.toCheck).map(({ receptionId, number }) => ({ kind: 'check' as const, receptionId, number, code })) : []),
    ...(access.returns ? found.returns.filter((entry) => entry.confirmable).map(({ tourId, number }) => ({ kind: 'confirm' as const, tourId, number, code })) : []),
    ...(access.prepare ? found.tours.filter((entry) => !entry.frozen).map(({ tourId, number }) => ({ kind: 'prepare' as const, tourId, number, depotId, code })) : []),
    ...(access.stock && found.packages.length === 1 ? [{ kind: 'package' as const, packageId: found.packages[0].id, depotId }] : []),
    ...(access.stock && ambiguous ? [{ kind: 'search' as const, query: code }] : []),
  ]
  const loaded = found.tours.filter((entry) => entry.loaded).map((entry) => entry.number)
  const known = found.receptions.length + found.tours.length + found.returns.length + found.packages.length > 0
  const base = { code, destinations, direct: destinations.length === 1 && !ambiguous }

  if (found.location) return { ...base, kind: 'location', locationCode: found.location.code }
  if (ambiguous) return { ...base, kind: 'ambiguous' }
  if (destinations.length > 0) return { ...base, kind: 'package' }
  if (loaded.length > 0) return { ...base, kind: 'inTruck', tours: loaded }
  return { ...base, kind: known ? 'handled' : 'unknown' }
}

const param = encodeURIComponent

/** Le chemin d'un geste : c'est l'écran d'arrivée qui ouvre sa fiche et réutilise ses commandes. */
export function destinationHref(destination: ScanDestination): string {
  switch (destination.kind) {
    case 'store': return `/depot/store?depot=${param(destination.depotId)}&location=${param(destination.code)}`
    case 'check': return `/depot/receptions/${destination.receptionId}?check=${param(destination.code)}`
    case 'confirm': return `/depot/returns/${destination.tourId}?confirm=${param(destination.code)}`
    case 'prepare': return `/depot/tours/${destination.tourId}?depot=${param(destination.depotId)}&line=${param(destination.code)}`
    case 'package': return `/depot/packages/${destination.packageId}?depot=${param(destination.depotId)}`
    case 'search': return `/depot/packages?q=${param(destination.query)}`
  }
}
