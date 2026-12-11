import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { tourKeys } from '@/modules/tours/hooks/useTours'

import { resourceCapacitiesApi, resourceGrantsApi } from '../api/resourceGrants.api'
import type {
  ResourceCapacityPayload,
  ResourceGrantPayload,
  ResourceType,
} from '../types/resource'

export const resourceKeys = {
  grants: (type: ResourceType, id: string) => ['resources', type, id, 'qualifications'] as const,
  capacities: (type: ResourceType, id: string) => ['resources', type, id, 'capacities'] as const,
}

/** Recharge la liste d'une ressource après une écriture, et confirme à l'écran. */
function useRefresh(key: readonly unknown[], message: string, alsoTours = false) {
  const queryClient = useQueryClient()

  return () => {
    void queryClient.invalidateQueries({ queryKey: key })
    // La capacité nette d'une tournée dépend de celle de ses ressources.
    if (alsoTours) void queryClient.invalidateQueries({ queryKey: tourKeys.all })
    toast.success(message)
  }
}

export function useResourceGrants(type: ResourceType, id: string) {
  return useQuery({
    queryKey: resourceKeys.grants(type, id),
    queryFn: () => resourceGrantsApi.list(type, id),
  })
}

/** Un refus du serveur (422, chevauchement…) remonte tel quel à l'écran qui appelle. */
export function useSaveGrant(type: ResourceType, id: string) {
  const { t } = useTranslation()
  const onSuccess = useRefresh(resourceKeys.grants(type, id), t('toast.saved'))

  return useMutation({
    mutationFn: ({ grantId, ...payload }: ResourceGrantPayload & { grantId?: string }) =>
      grantId === undefined
        ? resourceGrantsApi.create(type, id, payload)
        : resourceGrantsApi.update(grantId, payload),
    onSuccess,
  })
}

export function useRemoveGrant(type: ResourceType, id: string) {
  const { t } = useTranslation()
  const onSuccess = useRefresh(resourceKeys.grants(type, id), t('toast.deleted'))

  return useMutation({ mutationFn: (grantId: string) => resourceGrantsApi.remove(grantId), onSuccess })
}

export function useResourceCapacities(type: ResourceType, id: string) {
  return useQuery({
    queryKey: resourceKeys.capacities(type, id),
    queryFn: () => resourceCapacitiesApi.list(type, id),
  })
}

export function useSaveCapacity(type: ResourceType, id: string) {
  const { t } = useTranslation()
  const onSuccess = useRefresh(resourceKeys.capacities(type, id), t('toast.saved'), true)

  return useMutation({
    mutationFn: ({ capacityId, ...payload }: ResourceCapacityPayload & { capacityId?: string }) =>
      capacityId === undefined
        ? resourceCapacitiesApi.create(type, id, payload)
        : resourceCapacitiesApi.update(capacityId, payload),
    onSuccess,
  })
}

export function useRemoveCapacity(type: ResourceType, id: string) {
  const { t } = useTranslation()
  const onSuccess = useRefresh(resourceKeys.capacities(type, id), t('toast.deleted'), true)

  return useMutation({ mutationFn: (capacityId: string) => resourceCapacitiesApi.remove(capacityId), onSuccess })
}
