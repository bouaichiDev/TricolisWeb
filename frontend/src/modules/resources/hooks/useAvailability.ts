import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { unavailabilitiesApi, workScheduleApi } from '../api/availability.api'
import type { UnavailabilityPayload, WorkSchedulePeriod } from '../types/availability'
import type { ResourceType } from '../types/resource'

export const availabilityKeys = {
  schedule: (type: ResourceType, id: string) => ['resources', type, id, 'work-schedule'] as const,
  unavailabilities: (type: ResourceType, id: string) => ['resources', type, id, 'unavailabilities'] as const,
}

/** Recharge la fiche et le bandeau du planning : ils lisent les mêmes horaires. */
function useRefresh(keys: readonly (readonly unknown[])[], message: string) {
  const queryClient = useQueryClient()

  return () => {
    for (const queryKey of keys) void queryClient.invalidateQueries({ queryKey })
    void queryClient.invalidateQueries({ queryKey: ['planning', 'resource-availability'] })
    toast.success(message)
  }
}

export function useWorkSchedule(type: ResourceType, id: string) {
  return useQuery({ queryKey: availabilityKeys.schedule(type, id), queryFn: () => workScheduleApi.show(type, id) })
}

/** Un refus du serveur (422 sur `slots`) remonte tel quel à l'écran qui appelle. */
export function useSaveWorkSchedule(type: ResourceType, id: string) {
  const { t } = useTranslation()
  const onSuccess = useRefresh([availabilityKeys.schedule(type, id)], t('toast.saved'))

  return useMutation({
    mutationFn: (payload: WorkSchedulePeriod) => workScheduleApi.replace(type, id, payload),
    onSuccess,
  })
}

export function useUnavailabilities(type: ResourceType, id: string) {
  return useQuery({
    queryKey: availabilityKeys.unavailabilities(type, id),
    queryFn: () => unavailabilitiesApi.list(type, id),
  })
}

/** Création ou modification ; la réponse porte les tournées touchées (`meta.affectedTours`). */
export function useSaveUnavailability(type: ResourceType, id: string) {
  const { t } = useTranslation()
  const onSuccess = useRefresh([availabilityKeys.unavailabilities(type, id)], t('toast.saved'))

  return useMutation({
    mutationFn: ({ unavailabilityId, ...payload }: UnavailabilityPayload & { unavailabilityId?: string }) =>
      unavailabilityId === undefined
        ? unavailabilitiesApi.create(type, id, payload)
        : unavailabilitiesApi.update(unavailabilityId, payload),
    onSuccess,
  })
}

export function useCancelUnavailability(type: ResourceType, id: string) {
  const { t } = useTranslation()
  const onSuccess = useRefresh([availabilityKeys.unavailabilities(type, id)], t('resources.availability.cancelled'))

  return useMutation({ mutationFn: (unavailabilityId: string) => unavailabilitiesApi.cancel(unavailabilityId), onSuccess })
}
