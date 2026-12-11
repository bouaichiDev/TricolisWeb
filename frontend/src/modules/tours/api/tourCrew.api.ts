import { api } from '@/shared/api/client'

/** Équipage d'une tournée : une personne à la fois, ou toute une équipe. */
export const tourCrewApi = {
  add: (tourId: string, driverId: string) => api.post<unknown>(`/tours/${tourId}/crew`, { driverId }),

  remove: (tourId: string, driverId: string) => api.delete<void>(`/tours/${tourId}/crew/${driverId}`),

  assignTeam: (tourId: string, teamId: string) =>
    api.post<unknown>(`/tours/${tourId}/assign-team`, { teamId }),
}
