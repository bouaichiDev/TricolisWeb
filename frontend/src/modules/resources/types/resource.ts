import type { MeasurementUnit } from '@/modules/measurementUnits/types/measurementUnit'

/** Le type de ressource tel que les routes `resources/{resourceType}/…` le nomment. */
export type ResourceType = 'driver' | 'vehicle' | 'trailer' | 'handling_equipment'

/**
 * Aptitude attribuée à une ressource — `ResourceQualificationResource`.
 *
 * `value` est rendue avec trois décimales ; `unit` est le symbole de l'unité de
 * l'aptitude, `null` sans valeur. Une borne de validité vide est ouverte.
 */
export interface ResourceGrant {
  id: string
  resourceType: ResourceType
  resourceId: string
  qualificationId: string
  code: string
  name: string
  kind: 'skill' | 'equipment'
  level: number | null
  value: string | null
  unit: string | null
  validFrom: string | null
  validTo: string | null
}

export interface ResourceGrantPayload {
  qualificationId?: string
  level?: number | null
  value?: number | null
  validFrom?: string | null
  validTo?: string | null
}

/** Capacité d'une ressource — `ResourceCapacityResource`. */
export interface ResourceCapacity {
  id: string
  resourceType: ResourceType
  resourceId: string
  unitId: string
  unit?: MeasurementUnit | null
  value: string
  level: number | null
  validFrom: string | null
  validTo: string | null
}

export interface ResourceCapacityPayload {
  unitId?: string
  value?: number
  level?: number | null
  validFrom?: string | null
  validTo?: string | null
}
