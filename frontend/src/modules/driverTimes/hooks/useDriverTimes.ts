import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { driverTimesApi } from '../api/driverTimes.api'
import type { AddActivityPayload, CorrectActivityPayload, DriverTimeFilters, DriverTimeRow } from '../types/driverTime'
import { previousDay } from '../utils/driverTimeFormat'

export const driverTimeKeys = {
  all: ['driver-times'] as const,
  list: (filters: DriverTimeFilters) => [...driverTimeKeys.all, 'list', filters] as const,
  settings: () => [...driverTimeKeys.all, 'settings'] as const,
  day: (driverId: string, day: string) => [...driverTimeKeys.all, 'day', driverId, day] as const,
  history: (id: string) => [...driverTimeKeys.all, 'history', id] as const,
}

export function useDriverTimeList(filters: DriverTimeFilters) {
  return useQuery({
    queryKey: driverTimeKeys.list(filters),
    queryFn: () => driverTimesApi.list(filters),
    placeholderData: (previous) => previous,
  })
}

export function useDriverTimesSettings() {
  return useQuery({
    queryKey: driverTimeKeys.settings(),
    queryFn: () => driverTimesApi.settings(),
    staleTime: 5 * 60 * 1000,
  })
}

/**
 * Le résumé du jour de travail qui compte cette activité.
 *
 * Ce qui commence pendant un service compte le jour de ce service : une pause
 * prise à 0 h 30 appartient à la veille. Le serveur le sait (`activityIds`) ; on
 * lui demande donc la veille avec le jour, et le jour civil reste le repli.
 */
export function useActivityDay(row: DriverTimeRow | null) {
  const from = row === null ? '' : previousDay(row.day)

  return useQuery({
    queryKey: driverTimeKeys.day(row?.id ?? '', row?.day ?? ''),
    queryFn: () => driverTimesApi.days((row as DriverTimeRow).driverId, from, (row as DriverTimeRow).day),
    enabled: row !== null,
    select: (days) => days.find((day) => day.activityIds.includes(row?.id ?? ''))
      ?? days.find((day) => day.date === row?.day)
      ?? null,
  })
}

export function useActivityHistory(id: string | null) {
  return useQuery({
    queryKey: driverTimeKeys.history(id ?? ''),
    queryFn: () => driverTimesApi.history(id as string),
    enabled: id !== null,
  })
}

export function useCorrectActivity() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: ({ id, ...payload }: CorrectActivityPayload & { id: string }) => driverTimesApi.correct(id, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: driverTimeKeys.all })
      toast.success(t('toast.updated'))
    },
  })
}

export function useAddActivity() {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: ({ driverId, ...payload }: AddActivityPayload & { driverId: string }) => driverTimesApi.add(driverId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: driverTimeKeys.all })
      toast.success(t('toast.created'))
    },
  })
}
