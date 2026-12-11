import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ApiError } from '@/shared/api/errors'

import { buildCollectionQuery } from '../api/collectionMapping'
import { collectionsApi } from '../api/collections.api'
import type { CollectionFilters, ExpectedCollectionPayload } from '../types/collection'

export const collectionKeys = {
  all: ['collections'] as const,
  list: (filters: Partial<CollectionFilters>) => [...collectionKeys.all, 'list', buildCollectionQuery(filters)] as const,
  summary: (filters: Partial<CollectionFilters>) => [...collectionKeys.all, 'summary', buildCollectionQuery(filters, false)] as const,
  settings: () => [...collectionKeys.all, 'settings'] as const,
  detail: (id: string) => [...collectionKeys.all, 'detail', id] as const,
  history: (id: string) => [...collectionKeys.all, 'history', id] as const,
  order: (orderId: string) => [...collectionKeys.all, 'order', orderId] as const,
}

export function useCollectionList(filters: CollectionFilters) {
  return useQuery({ queryKey: collectionKeys.list(filters), queryFn: () => collectionsApi.list(filters), placeholderData: keepPreviousData })
}

export function useCollectionSummary(filters: CollectionFilters) {
  return useQuery({ queryKey: collectionKeys.summary(filters), queryFn: () => collectionsApi.summary(filters), placeholderData: keepPreviousData })
}

export function useCollectionSettings() {
  return useQuery({ queryKey: collectionKeys.settings(), queryFn: () => collectionsApi.settings(), staleTime: 5 * 60 * 1000 })
}

export function useCollection(id: string) {
  return useQuery({ queryKey: collectionKeys.detail(id), queryFn: () => collectionsApi.get(id), enabled: id !== '' })
}

export function useCollectionHistory(id: string) {
  return useQuery({ queryKey: collectionKeys.history(id), queryFn: () => collectionsApi.history(id), enabled: id !== '' })
}

/** Les encaissements d'une commande, en un appel, rangés par service. */
export function useOrderCollections(orderId: string, enabled: boolean) {
  return useQuery({
    queryKey: collectionKeys.order(orderId),
    queryFn: () => collectionsApi.list({ orderId, page: 1, perPage: 100 }),
    enabled: enabled && orderId !== '',
    staleTime: 30 * 1000,
    select: (page) => new Map(page.data.map((collection) => [collection.orderServiceId, collection])),
  })
}

/** Après un geste, tout ce qui touche aux encaissements est relu ; un 409 aussi : l'état a changé. */
function useCollectionGesture<Payload, Result>(gesture: (payload: Payload) => Promise<Result>, message: string) {
  const queryClient = useQueryClient()
  const refresh = () => void queryClient.invalidateQueries({ queryKey: collectionKeys.all })

  return useMutation({
    mutationFn: gesture,
    onSuccess: () => {
      refresh()
      toast.success(message)
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 409) refresh()
    },
  })
}

export function useSaveExpectedCollection(orderServiceId: string) {
  const { t } = useTranslation()

  return useCollectionGesture((payload: ExpectedCollectionPayload) => collectionsApi.saveExpected(orderServiceId, payload), t('collections.toast.saved'))
}

export function useValidateDeclaration() {
  const { t } = useTranslation()

  return useCollectionGesture((declarationId: string) => collectionsApi.validate(declarationId), t('collections.toast.validated'))
}

export function useRejectDeclaration() {
  const { t } = useTranslation()

  return useCollectionGesture(
    ({ declarationId, reason }: { declarationId: string; reason: string }) => collectionsApi.reject(declarationId, reason),
    t('collections.toast.rejected'),
  )
}
