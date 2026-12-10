import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { trailersApi } from '../api/trailers.api'
import type { TrailerFilters, TrailerPayload } from '../types/trailer'

export const trailerKeys = {
  all: ['trailers'] as const,
  list: (filters: TrailerFilters) => [...trailerKeys.all, 'list', filters] as const,
  detail: (id: string) => [...trailerKeys.all, 'detail', id] as const,
}

export function useTrailerList(filters: TrailerFilters, enabled = true) {
  return useQuery({
    queryKey: trailerKeys.list(filters),
    queryFn: () => trailersApi.list(filters),
    enabled,
    placeholderData: (previous) => previous,
  })
}

export function useTrailer(id: string | null) {
  return useQuery({
    queryKey: trailerKeys.detail(id ?? ''),
    queryFn: () => trailersApi.get(id as string),
    enabled: id !== null && id !== '',
  })
}

export function useCreateTrailer() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (payload: TrailerPayload) => trailersApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: trailerKeys.all })
      toast.success(t('toast.created'))
    },
  })
}

export function useUpdateTrailer() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: ({ id, ...payload }: Partial<TrailerPayload> & { id: string }) =>
      trailersApi.update(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: trailerKeys.all })
      toast.success(t('toast.updated'))
    },
  })
}

export function useDeleteTrailer() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (id: string) => trailersApi.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: trailerKeys.all })
      toast.success(t('toast.deleted'))
    },
  })
}
