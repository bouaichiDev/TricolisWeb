import type { CouplingType } from '@/modules/trailers/types/trailer'

/**
 * Véhicule — `VehicleListResource` / `VehicleDetailResource`.
 *
 * `vehicleTypeId` désigne une **valeur du référentiel `vehicle`**, dans
 * `type_items` : les trois référentiels de type ont été réunis le 26 août 2026.
 * La règle serveur `IsTypeItemOf('vehicle')` vérifie la provenance.
 */
export interface Vehicle {
  id: string
  organizationId: string
  providerId: string | null
  vehicleTypeId: string
  code: string
  registrationNumber: string
  payloadCapacity: number | string
  volumeCapacity: number | string
  palletCapacity: number
  status: string
  providerName?: string
  vehicleTypeName?: string
  /** Dépôts de rattachement ; un retour nul vaut le dépôt de départ. */
  startDepotId?: string | null
  endDepotId?: string | null
  startDepot?: { id: string; code: string; name: string } | null
  endDepot?: { id: string; code: string; name: string } | null
  /** Permis requis, poids et dimensions : facultatifs, `null` tant qu'ils ne sont pas saisis. */
  licenseCategory?: string | null
  grossWeightKg?: number | null
  axleWeightKg?: number | null
  lengthM?: number | string | null
  widthM?: number | string | null
  heightM?: number | string | null
  floorLengthM?: number | string | null
  couplingType?: CouplingType | null
}

export interface VehiclePayload {
  providerId?: string | null
  vehicleTypeId: string
  code: string
  registrationNumber: string
  payloadCapacity: number
  volumeCapacity: number
  palletCapacity: number
  status: string
  /** Dépôts de rattachement ; un retour nul vaut le dépôt de départ. */
  startDepotId?: string | null
  endDepotId?: string | null
  /** Permis requis, poids et dimensions : facultatifs, `null` tant qu'ils ne sont pas saisis. */
  licenseCategory?: string | null
  grossWeightKg?: number | null
  axleWeightKg?: number | null
  lengthM?: number | null
  widthM?: number | null
  heightM?: number | null
  floorLengthM?: number | null
  couplingType?: CouplingType | null
}

export interface VehicleFilters {
  page: number
  perPage: number
  search?: string
  status?: string
  providerId?: string
  vehicleTypeId?: string
  payloadCapacityMin?: number
  volumeCapacityMin?: number
  palletCapacityMin?: number
  sort?: string
  direction?: 'asc' | 'desc'
}
