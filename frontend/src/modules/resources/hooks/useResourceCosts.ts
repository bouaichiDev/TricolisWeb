import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { tourKeys } from '@/modules/tours/hooks/useTours'

import { resourceCostsApi } from '../api/resourceCosts.api'
import type { ResourceCostPayload } from '../types/cost'
import type { ResourceType } from '../types/resource'

const costsKey = (type: ResourceType, id: string) => ['resources', type, id, 'costs'] as const

export function useResourceCosts(type: ResourceType, id: string, enabled: boolean) {
  return useQuery({
    queryKey: costsKey(type, id),
    queryFn: () => resourceCostsApi.list(type, id),
    enabled,
  })
}

/** Après une écriture : la liste, et les estimations de tournée qui s’appuient sur ces taux. */
function useRefresh(type: ResourceType, id: string, message: string) {
  const queryClient = useQueryClient()

  return () => {
    void queryClient.invalidateQueries({ queryKey: costsKey(type, id) })
    void queryClient.invalidateQueries({ queryKey: tourKeys.all })
    toast.success(message)
  }
}

/** Un refus du serveur (422, chevauchement, devise…) remonte tel quel à l’écran. */
export function useSaveCost(type: ResourceType, id: string) {
  const { t } = useTranslation()
  const onSuccess = useRefresh(type, id, t('toast.saved'))

  return useMutation({
    mutationFn: ({ costId, ...payload }: ResourceCostPayload & { costId?: string }) =>
      costId === undefined
        ? resourceCostsApi.create(type, id, payload)
        : resourceCostsApi.update(costId, payload),
    onSuccess,
  })
}

export function useRemoveCost(type: ResourceType, id: string) {
  const { t } = useTranslation()
  const onSuccess = useRefresh(type, id, t('toast.deleted'))

  return useMutation({ mutationFn: (costId: string) => resourceCostsApi.remove(costId), onSuccess })
}
