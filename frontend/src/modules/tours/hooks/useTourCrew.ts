import { useMutation, useQueryClient } from '@tanstack/react-query'

import { tourCrewApi } from '../api/tourCrew.api'
import { tourKeys } from './useTours'

/**
 * Composer l'équipage.
 *
 * Le refus du serveur (422 sur `driverId` ou `teamId`) remonte tel quel à
 * l'écran ; le succès recharge les tournées.
 */
function useCrewMutation<T>(call: (value: T) => Promise<unknown>) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: call,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tourKeys.all }),
  })
}

export const useAddCrewMember = (tourId: string) =>
  useCrewMutation((driverId: string) => tourCrewApi.add(tourId, driverId))

export const useRemoveCrewMember = (tourId: string) =>
  useCrewMutation((driverId: string) => tourCrewApi.remove(tourId, driverId))

export const useAssignTeam = (tourId: string) =>
  useCrewMutation((teamId: string) => tourCrewApi.assignTeam(tourId, teamId))
