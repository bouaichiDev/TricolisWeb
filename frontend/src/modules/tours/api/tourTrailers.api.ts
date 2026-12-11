import { api } from '@/shared/api/client'

/** Attelage des remorques à une tournée. */
export const tourTrailersApi = {
  attach: (tourId: string, trailerId: string) =>
    api.post<unknown>(`/tours/${tourId}/trailers`, { trailerId }),

  detach: (tourId: string, trailerId: string) =>
    api.delete<void>(`/tours/${tourId}/trailers/${trailerId}`),
}
