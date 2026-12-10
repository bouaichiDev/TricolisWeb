import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

import type {
  ResourceCapacity,
  ResourceCapacityPayload,
  ResourceGrant,
  ResourceGrantPayload,
  ResourceType,
} from '../types/resource'

/** Aptitudes attribuées à une ressource. */
export const resourceGrantsApi = {
  list: (type: ResourceType, id: string) =>
    api.get<ApiResource<ResourceGrant[]>>(`/resources/${type}/${id}/qualifications`).then((r) => r.data),

  create: (type: ResourceType, id: string, payload: ResourceGrantPayload) =>
    api.post<ApiResource<ResourceGrant>>(`/resources/${type}/${id}/qualifications`, payload).then((r) => r.data),

  update: (grantId: string, payload: ResourceGrantPayload) =>
    api.patch<ApiResource<ResourceGrant>>(`/resource-qualifications/${grantId}`, payload).then((r) => r.data),

  remove: (grantId: string) => api.delete<void>(`/resource-qualifications/${grantId}`),
}

/** Capacités d'une ressource. */
export const resourceCapacitiesApi = {
  list: (type: ResourceType, id: string) =>
    api.get<ApiResource<ResourceCapacity[]>>(`/resources/${type}/${id}/capacities`).then((r) => r.data),

  create: (type: ResourceType, id: string, payload: ResourceCapacityPayload) =>
    api.post<ApiResource<ResourceCapacity>>(`/resources/${type}/${id}/capacities`, payload).then((r) => r.data),

  update: (capacityId: string, payload: ResourceCapacityPayload) =>
    api.patch<ApiResource<ResourceCapacity>>(`/resource-capacities/${capacityId}`, payload).then((r) => r.data),

  remove: (capacityId: string) => api.delete<void>(`/resource-capacities/${capacityId}`),
}
