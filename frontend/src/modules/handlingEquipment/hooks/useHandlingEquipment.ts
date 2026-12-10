import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { handlingEquipmentApi } from '../api/handlingEquipment.api'
import type { HandlingEquipmentFilters, HandlingEquipmentPayload } from '../types/handlingEquipment'

export const handlingEquipmentKeys = {
  all: ['handling-equipment'] as const,
  list: (filters: HandlingEquipmentFilters) => [...handlingEquipmentKeys.all, 'list', filters] as const,
  detail: (id: string) => [...handlingEquipmentKeys.all, 'detail', id] as const,
}

export function useHandlingEquipmentList(filters: HandlingEquipmentFilters, enabled = true) {
  return useQuery({
    queryKey: handlingEquipmentKeys.list(filters),
    queryFn: () => handlingEquipmentApi.list(filters),
    enabled,
    placeholderData: (previous) => previous,
  })
}

export function useHandlingEquipment(id: string | null) {
  return useQuery({
    queryKey: handlingEquipmentKeys.detail(id ?? ''),
    queryFn: () => handlingEquipmentApi.get(id as string),
    enabled: id !== null && id !== '',
  })
}

export function useCreateHandlingEquipment() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (payload: HandlingEquipmentPayload) => handlingEquipmentApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: handlingEquipmentKeys.all })
      toast.success(t('toast.created'))
    },
  })
}

export function useUpdateHandlingEquipment() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: ({ id, ...payload }: HandlingEquipmentPayload & { id: string }) =>
      handlingEquipmentApi.update(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: handlingEquipmentKeys.all })
      toast.success(t('toast.updated'))
    },
  })
}

export function useDeleteHandlingEquipment() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (id: string) => handlingEquipmentApi.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: handlingEquipmentKeys.all })
      toast.success(t('toast.deleted'))
    },
  })
}
