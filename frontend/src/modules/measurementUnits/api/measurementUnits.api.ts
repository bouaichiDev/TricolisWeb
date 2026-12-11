import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource } from '@/shared/api/types'

import type {
  MeasurementUnit,
  MeasurementUnitFilters,
  MeasurementUnitPayload,
} from '../types/measurementUnit'

export const measurementUnitsApi = {
  list: (filters: MeasurementUnitFilters) =>
    api.get<ApiCollection<MeasurementUnit>>('/measurement-units', { query: { ...filters } }),

  get: (id: string) =>
    api.get<ApiResource<MeasurementUnit>>(`/measurement-units/${id}`).then((response) => response.data),

  create: (payload: MeasurementUnitPayload) =>
    api.post<ApiResource<MeasurementUnit>>('/measurement-units', payload).then((response) => response.data),

  update: (id: string, payload: MeasurementUnitPayload) =>
    api
      .patch<ApiResource<MeasurementUnit>>(`/measurement-units/${id}`, payload)
      .then((response) => response.data),

  remove: (id: string) => api.delete<void>(`/measurement-units/${id}`),
}
