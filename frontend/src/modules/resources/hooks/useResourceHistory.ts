import { useQuery } from '@tanstack/react-query'

import { resourceHistoryApi } from '../api/resourceHistory.api'
import type { ResourceType } from '../types/resource'

export function useResourceHistory(type: ResourceType, id: string, at: string) {
  return useQuery({
    queryKey: ['resources', type, id, 'history', at] as const,
    queryFn: () => resourceHistoryApi.at(type, id, at),
    enabled: at !== '',
  })
}
