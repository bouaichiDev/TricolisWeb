import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { tourKeys } from '@/modules/tours/hooks/useTours'

import { planningApi } from '../api/planning.api'
import type { PoolFilters } from '../types/pool'

export const planningKeys = {
  all: ['planning'] as const,
  pool: (filters: PoolFilters) => [...planningKeys.all, 'pool', filters] as const,
}

export function usePlanningPool(filters: PoolFilters, allPages = false) {
  return useQuery({
    queryKey: [...planningKeys.pool(filters), allPages],
    queryFn: async () => {
      const first = await planningApi.pool(filters)
      if (!allPages || first.meta.lastPage <= 1) return first

      const data = [...first.data]
      for (let page = 2; page <= first.meta.lastPage; page++) {
        data.push(...(await planningApi.pool({ ...filters, page })).data)
      }
      return { ...first, data: [...new Map(data.map((order) => [order.id, order])).values()] }
    },
    placeholderData: (previous) => previous,
  })
}

/**
 * Planifier une commande ou des services dans une tournée.
 *
 * Le pool **et** les tournées sont rafraîchis : ce qui entre dans une tournée
 * sort du pool, et laisser l'un des deux en arrière montrerait deux vérités.
 */
export function usePlanIntoTour() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      tourId,
      ...payload
    }: {
      tourId: string
      orderIds?: string[]
      orderServiceIds?: string[]
    }) => planningApi.plan(tourId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planningKeys.all })
      void queryClient.invalidateQueries({ queryKey: tourKeys.all })
    },
  })
}

/**
 * Retirer une commande ou des services d'une tournée.
 *
 * Mêmes invalidations que la planification, et pour la même raison : ce qui
 * sort d'une tournée rentre au pool.
 */
export function useUnplanFromTour() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: ({
      tourId,
      ...payload
    }: {
      tourId: string
      orderIds?: string[]
      orderServiceIds?: string[]
    }) => planningApi.unplan(tourId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: planningKeys.all })
      void queryClient.invalidateQueries({ queryKey: tourKeys.all })
    },
  })
}
