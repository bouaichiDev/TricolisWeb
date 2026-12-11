import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource } from '@/shared/api/types'

import type { Team, TeamFilters, TeamPayload } from '../types/team'

export const teamsApi = {
  list: (filters: TeamFilters) => api.get<ApiCollection<Team>>('/teams', { query: { ...filters } }),

  get: (id: string) => api.get<ApiResource<Team>>(`/teams/${id}`).then((response) => response.data),

  create: (payload: TeamPayload) =>
    api.post<ApiResource<Team>>('/teams', payload).then((response) => response.data),

  update: (id: string, payload: Partial<TeamPayload>) =>
    api.patch<ApiResource<Team>>(`/teams/${id}`, payload).then((response) => response.data),

  remove: (id: string) => api.delete<void>(`/teams/${id}`),
}
