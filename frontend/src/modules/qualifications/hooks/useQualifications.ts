import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { qualificationsApi } from '../api/qualifications.api'
import type { QualificationFilters, QualificationPayload } from '../types/qualification'

export const qualificationKeys = {
  all: ['qualifications'] as const,
  list: (filters: QualificationFilters) => [...qualificationKeys.all, 'list', filters] as const,
  detail: (id: string) => [...qualificationKeys.all, 'detail', id] as const,
}

export function useQualificationList(filters: QualificationFilters, enabled = true) {
  return useQuery({
    queryKey: qualificationKeys.list(filters),
    queryFn: () => qualificationsApi.list(filters),
    enabled,
    placeholderData: (previous) => previous,
  })
}

export function useQualification(id: string | null) {
  return useQuery({
    queryKey: qualificationKeys.detail(id ?? ''),
    queryFn: () => qualificationsApi.get(id as string),
    enabled: id !== null && id !== '',
  })
}

export function useCreateQualification() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (payload: QualificationPayload) => qualificationsApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qualificationKeys.all })
      toast.success(t('toast.created'))
    },
  })
}

export function useUpdateQualification() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: ({ id, ...payload }: QualificationPayload & { id: string }) =>
      qualificationsApi.update(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qualificationKeys.all })
      toast.success(t('toast.updated'))
    },
  })
}

export function useDeleteQualification() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (id: string) => qualificationsApi.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qualificationKeys.all })
      toast.success(t('toast.deleted'))
    },
  })
}
