import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { teamsApi } from '../api/teams.api'
import type { TeamFilters, TeamPayload } from '../types/team'

export const teamKeys = {
  all: ['teams'] as const,
  list: (filters: TeamFilters) => [...teamKeys.all, 'list', filters] as const,
  detail: (id: string) => [...teamKeys.all, 'detail', id] as const,
}

export function useTeamList(filters: TeamFilters, enabled = true) {
  return useQuery({
    queryKey: teamKeys.list(filters),
    queryFn: () => teamsApi.list(filters),
    enabled,
    placeholderData: (previous) => previous,
  })
}

export function useTeam(id: string | null) {
  return useQuery({
    queryKey: teamKeys.detail(id ?? ''),
    queryFn: () => teamsApi.get(id as string),
    enabled: id !== null && id !== '',
  })
}

export function useCreateTeam() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (payload: TeamPayload) => teamsApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamKeys.all })
      toast.success(t('toast.created'))
    },
  })
}

export function useUpdateTeam() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: ({ id, ...payload }: Partial<TeamPayload> & { id: string }) =>
      teamsApi.update(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamKeys.all })
      toast.success(t('toast.updated'))
    },
  })
}

export function useDeleteTeam() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (id: string) => teamsApi.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: teamKeys.all })
      toast.success(t('toast.deleted'))
    },
  })
}
