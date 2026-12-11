/**
 * Engin de manutention (transpalette, diable…) — `HandlingEquipmentResource`.
 *
 * Embarqué, il occupe de la place : son poids, son volume et sa longueur de
 * plancher se retirent de la capacité réelle de la tournée.
 */
export interface HandlingEquipment {
  id: string
  organizationId: string
  depotId: string | null
  handlingTypeId: string
  code: string
  name: string
  serialNumber: string | null
  weightKg: number
  occupiedVolumeM3: number | string
  occupiedFloorM: number | string
  status: string
  handlingType?: { id: string; code: string; name: string } | null
}

export interface HandlingEquipmentPayload {
  depotId?: string | null
  handlingTypeId?: string
  code?: string
  name?: string
  serialNumber?: string | null
  weightKg?: number
  occupiedVolumeM3?: number
  occupiedFloorM?: number
  status?: string
}

export interface HandlingEquipmentFilters {
  page: number
  perPage: number
  search?: string
  status?: string
  handlingTypeId?: string
  depotId?: string
}
