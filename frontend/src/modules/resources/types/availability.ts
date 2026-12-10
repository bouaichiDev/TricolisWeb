import type { ResourceType } from './resource'

/** Plage hebdomadaire — jour ISO 1 (lundi) à 7 (dimanche), heures murales `HH:MM`. */
export interface WorkSlot {
  weekday: number
  startsAt: string
  endsAt: string
}

/** L'horaire d'une période de validité ; une borne vide est ouverte. */
export interface WorkSchedulePeriod {
  validFrom: string | null
  validTo: string | null
  slots: WorkSlot[]
}

/** Une indisponibilité — `ResourceUnavailabilityResource` (instants ISO 8601 à l'heure de l'organisation). */
export interface Unavailability {
  id: string
  resourceType: ResourceType
  resourceId: string
  startsAt: string
  endsAt: string
  reasonId: string
  reason?: { code: string; name: string }
  comment: string | null
  cancelledAt: string | null
}

export interface UnavailabilityPayload {
  startsAt?: string
  endsAt?: string
  reasonId?: string
  comment?: string | null
}

/** Tournée touchée par une indisponibilité acceptée malgré elle. */
export interface AffectedTour {
  tourId: string
  tourNumber: string
}

export interface UnavailabilityOutcome {
  data: Unavailability
  meta: { affectedTours?: AffectedTour[] }
}
