import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ApiError } from '@/shared/api/errors'

import { packageAnomaliesApi } from '../api/packageAnomalies.api'
import type { FoundPayload, OpenAnomalyPayload, PackageAnomalyDetail, PackageAnomalyFilters } from '../types/packageAnomaly'

export const packageAnomalyKeys = {
  all: ['package-anomalies'] as const,
  list: (filters: PackageAnomalyFilters) => [...packageAnomalyKeys.all, 'list', filters] as const,
  settings: () => [...packageAnomalyKeys.all, 'settings'] as const,
  detail: (id: string) => [...packageAnomalyKeys.all, 'detail', id] as const,
  locations: (id: string) => [...packageAnomalyKeys.all, 'locations', id] as const,
  packages: (search: string) => [...packageAnomalyKeys.all, 'packages', search] as const,
}

export function usePackageAnomalyList(filters: PackageAnomalyFilters) {
  return useQuery({
    queryKey: packageAnomalyKeys.list(filters),
    queryFn: () => packageAnomaliesApi.list(filters),
    placeholderData: (previous) => previous,
  })
}

export function usePackageAnomalySettings() {
  return useQuery({
    queryKey: packageAnomalyKeys.settings(),
    queryFn: () => packageAnomaliesApi.settings(),
    staleTime: 5 * 60 * 1000,
  })
}

export function usePackageAnomaly(id: string) {
  return useQuery({
    queryKey: packageAnomalyKeys.detail(id),
    queryFn: () => packageAnomaliesApi.get(id),
  })
}

export function useAnomalyLocations(id: string, enabled: boolean) {
  return useQuery({
    queryKey: packageAnomalyKeys.locations(id),
    queryFn: () => packageAnomaliesApi.locations(id),
    enabled,
  })
}

/** La recherche du colis à signaler : rien avant deux caractères, le serveur les exige. */
export function useAnomalyPackageSearch(search: string) {
  return useQuery({
    queryKey: packageAnomalyKeys.packages(search),
    queryFn: () => packageAnomaliesApi.searchPackages(search),
    enabled: search.trim().length >= 2,
  })
}

function useAnomalyGesture<Payload>(gesture: (payload: Payload) => Promise<PackageAnomalyDetail>, message: string) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: gesture,
    onSuccess: (anomaly) => {
      queryClient.setQueryData(packageAnomalyKeys.detail(anomaly.id), anomaly)
      void queryClient.invalidateQueries({ queryKey: packageAnomalyKeys.all })
      toast.success(message)
    },
    // Refusé parce qu'elle a changé : on la relit, le dialogue ne renverra pas une version périmée.
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) void queryClient.invalidateQueries({ queryKey: packageAnomalyKeys.all })
    },
  })
}

export function useOpenAnomaly() {
  const { t } = useTranslation()

  return useAnomalyGesture((payload: OpenAnomalyPayload) => packageAnomaliesApi.open(payload), t('packageAnomalies.toast.opened'))
}

export function useAddAnomalyNote(id: string) {
  const { t } = useTranslation()

  return useAnomalyGesture((payload: { note: string; version?: number }) => packageAnomaliesApi.addNote(id, payload), t('packageAnomalies.toast.noted'))
}

export function useConfirmAnomalyFound(id: string) {
  const { t } = useTranslation()

  return useAnomalyGesture((payload: FoundPayload) => packageAnomaliesApi.found(id, payload), t('packageAnomalies.toast.found'))
}

export function useRegularizeAnomaly(id: string) {
  const { t } = useTranslation()

  return useAnomalyGesture((payload: { reason: string; version?: number }) => packageAnomaliesApi.regularize(id, payload), t('packageAnomalies.toast.regularized'))
}

export function useReintegrateAnomaly(id: string) {
  const { t } = useTranslation()

  return useAnomalyGesture((payload: { reason: string; stockLocationId: string; version?: number }) => packageAnomaliesApi.reintegrate(id, payload), t('packageAnomalies.toast.reintegrated'))
}
