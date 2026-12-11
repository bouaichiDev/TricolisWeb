import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ordersApi } from '@/modules/orders/api/orders.api'
import type { AsyncOption } from '@/shared/components/form/AsyncSelect'

import { exceptionalApi } from '../api/exceptional.api'
import type { ExceptionalLinkPayload, ExceptionalPackagePayload, ExceptionalReceptionPayload } from '../types/exceptional'
import { receptionKeys } from './useReceptions'

export const exceptionalKeys = {
  creations: (id: string) => [...receptionKeys.all, 'exceptional-creations', id] as const,
  exceptions: (id: string) => [...receptionKeys.all, 'exceptions', id] as const,
}

export function useExceptionalCreations(id: string, enabled = true) {
  return useQuery({ queryKey: exceptionalKeys.creations(id), queryFn: () => exceptionalApi.creations(id), enabled: enabled && id !== '' })
}

export function useReceptionExceptions(id: string, enabled = true) {
  return useQuery({ queryKey: exceptionalKeys.exceptions(id), queryFn: () => exceptionalApi.exceptions(id), enabled: enabled && id !== '' })
}

/** Commandes du client de la réception : le colis exceptionnel naît dans l'une d'elles. */
export function useCustomerOrderOptions(customerId: string | undefined, search: string) {
  const query = useQuery({
    queryKey: ['receptions', 'exceptional', 'orders', customerId, search],
    queryFn: () => ordersApi.list({ page: 1, perPage: 50, customerId, search: search || undefined }),
    enabled: customerId !== undefined && customerId !== '',
    staleTime: 30 * 1000,
  })

  return {
    isLoading: query.isPending && customerId !== undefined,
    options: (query.data?.data ?? []).map(
      (order): AsyncOption => ({ value: order.id, label: order.orderNumber, hint: order.externalReference ?? undefined }),
    ),
  }
}

const showError = (error: Error) => toast.error(error.message)

/** Une création touche la réception, ses colis, ses signalements et son historique : tout se recharge. */
function useRefreshAll() {
  const client = useQueryClient()

  return () => client.invalidateQueries({ queryKey: receptionKeys.all })
}

export function useCreateExceptionalReception() {
  const { t } = useTranslation()
  const refresh = useRefreshAll()

  return useMutation({
    mutationFn: (payload: ExceptionalReceptionPayload) => exceptionalApi.createReception(payload),
    onSuccess: () => toast.success(t('receptions.exceptional.toast.reception')),
    onError: showError,
    onSettled: refresh,
  })
}

export function useCreateExceptionalPackage(id: string) {
  const { t } = useTranslation()
  const refresh = useRefreshAll()

  return useMutation({
    mutationFn: (payload: ExceptionalPackagePayload) => exceptionalApi.createPackage(id, payload),
    onSuccess: () => toast.success(t('receptions.exceptional.toast.package')),
    onError: showError,
    onSettled: refresh,
  })
}

export function useLinkPackageExceptionally(id: string) {
  const { t } = useTranslation()
  const refresh = useRefreshAll()

  return useMutation({
    mutationFn: (payload: ExceptionalLinkPayload) => exceptionalApi.linkPackage(id, payload),
    onSuccess: () => toast.success(t('receptions.exceptional.toast.link')),
    onError: showError,
    onSettled: refresh,
  })
}
