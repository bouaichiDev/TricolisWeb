import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

import type {
  Unavailability,
  UnavailabilityOutcome,
  UnavailabilityPayload,
  WorkSchedulePeriod,
} from '../types/availability'
import type { ResourceType } from '../types/resource'

/** Horaires de travail d'une ressource, par période de validité. */
export const workScheduleApi = {
  show: (type: ResourceType, id: string) =>
    api.get<ApiResource<WorkSchedulePeriod[]>>(`/resources/${type}/${id}/work-schedule`).then((r) => r.data),

  /** Remplace l'horaire de la période ; une liste vide la supprime. */
  replace: (type: ResourceType, id: string, payload: WorkSchedulePeriod) =>
    api.put<ApiResource<WorkSchedulePeriod[]>>(`/resources/${type}/${id}/work-schedule`, payload).then((r) => r.data),
}

/** Indisponibilités exceptionnelles ; l'écriture rend aussi les tournées touchées. */
export const unavailabilitiesApi = {
  list: (type: ResourceType, id: string) =>
    api.get<ApiResource<Unavailability[]>>(`/resources/${type}/${id}/unavailabilities`).then((r) => r.data),

  create: (type: ResourceType, id: string, payload: UnavailabilityPayload) =>
    api.post<UnavailabilityOutcome>(`/resources/${type}/${id}/unavailabilities`, payload),

  update: (unavailabilityId: string, payload: UnavailabilityPayload) =>
    api.patch<UnavailabilityOutcome>(`/resource-unavailabilities/${unavailabilityId}`, payload),

  cancel: (unavailabilityId: string) =>
    api.post<ApiResource<Unavailability>>(`/resource-unavailabilities/${unavailabilityId}/cancel`, {}).then((r) => r.data),
}
