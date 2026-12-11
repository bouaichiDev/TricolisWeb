/** Type d'attelage : celui de la remorque doit correspondre à celui du véhicule tracteur. */
export type CouplingType = 'ball' | 'fifth_wheel' | 'pin'

export const COUPLING_TYPES: CouplingType[] = ['ball', 'fifth_wheel', 'pin']

/**
 * Remorque — `TrailerListResource` / `TrailerDetailResource`.
 *
 * `trailerTypeId` désigne une valeur du référentiel `trailer` de `type_items`.
 * Les dimensions n'existent que sur le détail.
 */
export interface Trailer {
  id: string
  organizationId: string
  providerId: string | null
  trailerTypeId: string
  code: string
  registrationNumber: string
  couplingType: CouplingType
  payloadCapacity: number | string
  volumeCapacity: number | string
  palletCapacity: number
  status: string
  providerName?: string | null
  trailerTypeName?: string
  /** Dépôts de rattachement ; un retour nul vaut le dépôt de départ. */
  startDepotId?: string | null
  endDepotId?: string | null
  startDepot?: { id: string; code: string; name: string } | null
  endDepot?: { id: string; code: string; name: string } | null
  floorLengthM?: number | string | null
  lengthM?: number | string | null
  widthM?: number | string | null
  heightM?: number | string | null
  grossWeightKg?: number | null
  /** Relations du détail seulement. */
  provider?: { id: string; name: string } | null
  trailerType?: { id: string; name: string } | null
}

export interface TrailerPayload {
  providerId?: string | null
  trailerTypeId: string
  code: string
  registrationNumber: string
  couplingType: CouplingType
  payloadCapacity: number
  volumeCapacity: number
  palletCapacity: number
  status: string
  /** Dépôts de rattachement ; un retour nul vaut le dépôt de départ. */
  startDepotId?: string | null
  endDepotId?: string | null
  floorLengthM?: number | null
  lengthM?: number | null
  widthM?: number | null
  heightM?: number | null
  grossWeightKg?: number | null
}

export interface TrailerFilters {
  page: number
  perPage: number
  search?: string
  status?: string
  providerId?: string
  trailerTypeId?: string
  couplingType?: string
  sort?: string
  direction?: 'asc' | 'desc'
}
