import { useQuery } from '@tanstack/react-query'

import type { ResourceType } from '@/modules/resources/types/resource'

import { resourceAvailabilityApi } from '../api/planning.api'
import { planningKeys } from './usePlanning'

export const resourceDayKeys = {
  day: (type: ResourceType, date: string) => [...planningKeys.all, 'resource-availability', type, date] as const,
}

export function useResourceDay(type: ResourceType, date: string, enabled = true) {
  return useQuery({
    queryKey: resourceDayKeys.day(type, date),
    queryFn: () => resourceAvailabilityApi.forDay(type, date),
    enabled,
  })
}
