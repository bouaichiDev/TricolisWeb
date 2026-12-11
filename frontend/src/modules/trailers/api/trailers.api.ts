import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource } from '@/shared/api/types'

import type { Trailer, TrailerFilters, TrailerPayload } from '../types/trailer'

export const trailersApi = {
  list: (filters: TrailerFilters) =>
    api.get<ApiCollection<Trailer>>('/trailers', { query: { ...filters } }),

  get: (id: string) =>
    api.get<ApiResource<Trailer>>(`/trailers/${id}`).then((response) => response.data),

  create: (payload: TrailerPayload) =>
    api.post<ApiResource<Trailer>>('/trailers', payload).then((response) => response.data),

  update: (id: string, payload: Partial<TrailerPayload>) =>
    api.patch<ApiResource<Trailer>>(`/trailers/${id}`, payload).then((response) => response.data),

  remove: (id: string) => api.delete<void>(`/trailers/${id}`),
}
