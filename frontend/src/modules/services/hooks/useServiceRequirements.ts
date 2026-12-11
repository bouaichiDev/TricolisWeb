import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { servicesApi, type RequirementPayload } from '../api/services.api'
import { serviceKeys } from './useServices'

/** Remplace les exigences d'un service ; la fiche rendue par le serveur remplace celle du cache. */
export function useSaveServiceRequirements(id: string) {
  const queryClient = useQueryClient()
  const { t } = useTranslation()

  return useMutation({
    mutationFn: (requirements: RequirementPayload[]) => servicesApi.putRequirements(id, requirements),
    onSuccess: (service) => {
      queryClient.setQueryData(serviceKeys.detail(id), service)
      void queryClient.invalidateQueries({ queryKey: serviceKeys.lists() })
      toast.success(t('toast.saved'))
    },
  })
}
