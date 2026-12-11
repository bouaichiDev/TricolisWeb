import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource } from '@/shared/api/types'

import type { Qualification, QualificationFilters, QualificationPayload } from '../types/qualification'

export const qualificationsApi = {
  list: (filters: QualificationFilters) =>
    api.get<ApiCollection<Qualification>>('/qualifications', { query: { ...filters } }),

  get: (id: string) =>
    api.get<ApiResource<Qualification>>(`/qualifications/${id}`).then((response) => response.data),

  create: (payload: QualificationPayload) =>
    api.post<ApiResource<Qualification>>('/qualifications', payload).then((response) => response.data),

  update: (id: string, payload: QualificationPayload) =>
    api.patch<ApiResource<Qualification>>(`/qualifications/${id}`, payload).then((response) => response.data),

  remove: (id: string) => api.delete<void>(`/qualifications/${id}`),
}
