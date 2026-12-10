import { useMutation, useQueryClient } from '@tanstack/react-query'

import { tourTrailersApi } from '../api/tourTrailers.api'
import { tourKeys } from './useTours'

/**
 * Atteler ou dételer une remorque.
 *
 * Le refus du serveur (422 sur `trailerId`) remonte tel quel à l'écran ; le
 * succès recharge les tournées, dont la liste (`vehicleCapacity`) suit l'ensemble.
 */
function useTrailerMutation(call: (trailerId: string) => Promise<unknown>) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: call,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tourKeys.all }),
  })
}

export const useAttachTrailer = (tourId: string) =>
  useTrailerMutation((trailerId) => tourTrailersApi.attach(tourId, trailerId))

export const useDetachTrailer = (tourId: string) =>
  useTrailerMutation((trailerId) => tourTrailersApi.detach(tourId, trailerId))
