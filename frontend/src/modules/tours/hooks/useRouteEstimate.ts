import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { routePlanningApi } from '../api/routePlanning.api'
import { tourKeys } from './useTours'

const keyFor = (id: string | null) => [...tourKeys.detail(id ?? ''), 'estimate'] as const

export function useRouteEstimate(id: string | null) {
  return useQuery({
    queryKey: keyFor(id),
    queryFn: () => routePlanningApi.estimate(id!),
    enabled: id !== null,
    staleTime: 30_000,
  })
}

export function useRecalculateRoute() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: routePlanningApi.recalculate,
    onSuccess: async (data, id) => {
      const key = keyFor(id)
      await client.cancelQueries({ queryKey: key, exact: true })
      client.setQueryData(key, data)
      void client.invalidateQueries({ queryKey: [...tourKeys.all, 'list'] })
      void client.invalidateQueries({ queryKey: tourKeys.detail(id), exact: true })
    },
  })
}
