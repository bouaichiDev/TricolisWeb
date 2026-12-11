import { useQuery } from '@tanstack/react-query'

import { tourCostApi } from '../api/tourCost.api'
import { tourKeys } from './useTours'

/** Estimation du coût d’une tournée ; sans le droit de la lire, rien n’est demandé. */
export function useTourCost(tourId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...tourKeys.all, 'cost', tourId],
    queryFn: () => tourCostApi.estimate(tourId),
    enabled,
  })
}
