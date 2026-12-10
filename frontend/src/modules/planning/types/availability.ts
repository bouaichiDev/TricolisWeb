import type { ResourceType } from '@/modules/resources/types/resource'

export interface DaySpan {
  from: string
  to: string
}

/** Une ressource et sa journée — `GET planning/resource-availability`, instants ISO 8601 à l'heure de l'organisation. */
export interface ResourceDay {
  resourceType: ResourceType
  resourceId: string
  code: string
  name: string
  workSlots: DaySpan[]
  unavailabilities: (DaySpan & { reason: string })[]
  tours: (DaySpan & { tourId: string; tourNumber: string })[]
  /** Vrai si la ressource peut prendre une tournée : maintenant le jour même, sinon sur le jour entier. */
  availableNow: boolean
}
