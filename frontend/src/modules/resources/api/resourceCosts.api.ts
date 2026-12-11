import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

import type { ResourceCost, ResourceCostPayload } from '../types/cost'
import type { ResourceType } from '../types/resource'

/** Coûts datés d’une ressource. */
export const resourceCostsApi = {
  list: (type: ResourceType, id: string) =>
    api.get<ApiResource<ResourceCost[]>>(`/resources/${type}/${id}/costs`).then((r) => r.data),

  create: (type: ResourceType, id: string, payload: ResourceCostPayload) =>
    api.post<ApiResource<ResourceCost>>(`/resources/${type}/${id}/costs`, payload).then((r) => r.data),

  update: (costId: string, payload: ResourceCostPayload) =>
    api.patch<ApiResource<ResourceCost>>(`/resource-costs/${costId}`, payload).then((r) => r.data),

  remove: (costId: string) => api.delete<void>(`/resource-costs/${costId}`),
}
