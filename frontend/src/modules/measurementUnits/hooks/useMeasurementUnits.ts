import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { measurementUnitsApi } from '../api/measurementUnits.api'
import type { MeasurementUnitFilters, MeasurementUnitPayload } from '../types/measurementUnit'

export const measurementUnitKeys = {
  all: ['measurement-units'] as const,
  list: (filters: MeasurementUnitFilters) => [...measurementUnitKeys.all, 'list', filters] as const,
  detail: (id: string) => [...measurementUnitKeys.all, 'detail', id] as const,
}

export function useMeasurementUnitList(filters: MeasurementUnitFilters, enabled = true) {
  return useQuery({
    queryKey: measurementUnitKeys.list(filters),
    queryFn: () => measurementUnitsApi.list(filters),
    enabled,
    placeholderData: (previous) => previous,
  })
}

export function useMeasurementUnit(id: string | null) {
  return useQuery({
    queryKey: measurementUnitKeys.detail(id ?? ''),
    queryFn: () => measurementUnitsApi.get(id as string),
    enabled: id !== null && id !== '',
  })
}

export function useCreateMeasurementUnit() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (payload: MeasurementUnitPayload) => measurementUnitsApi.create(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: measurementUnitKeys.all })
      toast.success(t('toast.created'))
    },
  })
}

export function useUpdateMeasurementUnit() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: ({ id, ...payload }: MeasurementUnitPayload & { id: string }) =>
      measurementUnitsApi.update(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: measurementUnitKeys.all })
      toast.success(t('toast.updated'))
    },
  })
}

export function useDeleteMeasurementUnit() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (id: string) => measurementUnitsApi.remove(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: measurementUnitKeys.all })
      toast.success(t('toast.deleted'))
    },
  })
}
