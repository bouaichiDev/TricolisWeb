import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource } from '@/shared/api/types'

import type {
  HandlingEquipment,
  HandlingEquipmentFilters,
  HandlingEquipmentPayload,
} from '../types/handlingEquipment'

export const handlingEquipmentApi = {
  list: (filters: HandlingEquipmentFilters) =>
    api.get<ApiCollection<HandlingEquipment>>('/handling-equipment', { query: { ...filters } }),

  get: (id: string) =>
    api.get<ApiResource<HandlingEquipment>>(`/handling-equipment/${id}`).then((response) => response.data),

  create: (payload: HandlingEquipmentPayload) =>
    api.post<ApiResource<HandlingEquipment>>('/handling-equipment', payload).then((response) => response.data),

  update: (id: string, payload: HandlingEquipmentPayload) =>
    api
      .patch<ApiResource<HandlingEquipment>>(`/handling-equipment/${id}`, payload)
      .then((response) => response.data),

  remove: (id: string) => api.delete<void>(`/handling-equipment/${id}`),
}
