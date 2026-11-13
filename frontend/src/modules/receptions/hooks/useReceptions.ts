import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ApiError } from '@/shared/api/client'

import { depotUsersApi, receptionsApi } from '../api/receptions.api'
import type { CheckPayload, ReceptionFilters } from '../types/reception'

export const receptionKeys = {
  all: ['receptions'] as const,
  list: (filters: ReceptionFilters) => [...receptionKeys.all, 'list', filters] as const,
  detail: (id: string) => [...receptionKeys.all, 'detail', id] as const,
  packages: (id: string) => [...receptionKeys.all, 'packages', id] as const,
  depotUsers: (depotId: string) => ['depot-users', depotId] as const,
}

export function useReceptionList(filters: ReceptionFilters) {
  return useQuery({
    queryKey: receptionKeys.list(filters),
    queryFn: () => receptionsApi.list(filters),
    placeholderData: (previous) => previous,
  })
}

export function useReception(id: string) {
  return useQuery({ queryKey: receptionKeys.detail(id), queryFn: () => receptionsApi.get(id), enabled: id !== '' })
}

/** Les causes de dommage : un référentiel stable, lu une fois. */
export function useDamageCauses() {
  return useQuery({ queryKey: ['reception-damage-causes'], queryFn: () => receptionsApi.damageCauses(), staleTime: Infinity })
}

export function useReceptionPackages(id: string) {
  return useQuery({ queryKey: receptionKeys.packages(id), queryFn: () => receptionsApi.packages(id), enabled: id !== '' })
}

/** Recharger réception et colis : compteurs et versions changent ensemble. */
function useRefresh(id: string) {
  const client = useQueryClient()

  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: receptionKeys.detail(id) }),
      client.invalidateQueries({ queryKey: receptionKeys.packages(id) }),
      client.invalidateQueries({ queryKey: [...receptionKeys.all, 'list'] }),
    ])
}

/**
 * Constater un colis. Un 409 dit qu'un autre agent a constaté ce colis
 * entre-temps : on l'annonce et on recharge, sans rien réécrire.
 */
export function useCheckPackage(id: string) {
  const { t } = useTranslation()
  const refresh = useRefresh(id)

  return useMutation({
    mutationFn: (payload: CheckPayload) => receptionsApi.check(id, payload),
    onSuccess: () => toast.success(t('receptions.toast.checked')),
    onError: (error) => {
      toast.error(error instanceof ApiError && error.isConflict ? t('receptions.toast.conflict') : error.message)
    },
    onSettled: refresh,
  })
}

/** Un refus du serveur (422, 409) s'affiche : il ne doit jamais passer inaperçu. */
const showError = (error: Error) => toast.error(error.message)

export function useCloseReception(id: string) {
  const refresh = useRefresh(id)

  return useMutation({
    mutationFn: ({ partial, reason }: { partial: boolean; reason: string | null }) => receptionsApi.close(id, partial, reason),
    onError: showError,
    onSettled: refresh,
  })
}

export function useReopenReception(id: string) {
  const refresh = useRefresh(id)

  return useMutation({ mutationFn: (reason: string) => receptionsApi.reopen(id, reason), onError: showError, onSettled: refresh })
}

export function useDepotUsers(depotId: string) {
  return useQuery({ queryKey: receptionKeys.depotUsers(depotId), queryFn: () => depotUsersApi.list(depotId) })
}

export function useDepotUserMutations(depotId: string) {
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: receptionKeys.depotUsers(depotId) })

  return {
    add: useMutation({ mutationFn: (memberId: string) => depotUsersApi.add(depotId, memberId), onError: showError, onSettled: refresh }),
    remove: useMutation({ mutationFn: (id: string) => depotUsersApi.remove(depotId, id), onError: showError, onSettled: refresh }),
  }
}
