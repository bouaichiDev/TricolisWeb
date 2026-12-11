import { useMutation, useQueryClient } from '@tanstack/react-query'

import { tourHandlingEquipmentApi } from '../api/tourHandlingEquipment.api'
import { tourKeys } from './useTours'

/**
 * Embarquer ou débarquer un engin.
 *
 * Le refus du serveur (422 sur `handlingEquipmentId`) remonte tel quel à
 * l'écran ; le succès recharge les tournées, dont la capacité nette.
 */
function useEquipmentMutation(call: (equipmentId: string) => Promise<unknown>) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: call,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: tourKeys.all }),
  })
}

export const useLoadEquipment = (tourId: string) =>
  useEquipmentMutation((equipmentId) => tourHandlingEquipmentApi.load(tourId, equipmentId))

export const useUnloadEquipment = (tourId: string) =>
  useEquipmentMutation((equipmentId) => tourHandlingEquipmentApi.unload(tourId, equipmentId))
