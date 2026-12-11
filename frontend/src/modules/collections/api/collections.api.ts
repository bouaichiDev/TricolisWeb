import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource, PaginationMeta } from '@/shared/api/types'

import type {
  Collection,
  CollectionDeclaration,
  CollectionFilters,
  CollectionHistoryEntry,
  CollectionSettings,
  CollectionSummary,
  ExpectedCollectionPayload,
} from '../types/collection'
import { buildCollectionQuery, mapCollection, mapDeclaration, mapSummary } from './collectionMapping'

type Raw = Record<string, unknown>

const BASE = '/collections'

export interface CollectionPage {
  data: Collection[]
  meta: PaginationMeta
}

/** Le serveur tranche : droits, état de la déclaration (409), montant sous le déjà déclaré (409). */
export const collectionsApi = {
  list: (filters: Partial<CollectionFilters>): Promise<CollectionPage> =>
    api.get<ApiCollection<Raw>>(BASE, { query: buildCollectionQuery(filters) }).then((r) => ({ data: r.data.map(mapCollection), meta: r.meta })),

  summary: (filters: Partial<CollectionFilters>): Promise<CollectionSummary> =>
    api.get<ApiResource<Raw>>(`${BASE}/summary`, { query: buildCollectionQuery(filters, false) }).then((r) => mapSummary(r.data)),

  settings: () => api.get<ApiResource<CollectionSettings>>(`${BASE}/settings`).then((r) => r.data),

  get: (id: string): Promise<Collection> => api.get<ApiResource<Raw>>(`${BASE}/${id}`).then((r) => mapCollection(r.data)),

  history: (id: string) => api.get<ApiResource<CollectionHistoryEntry[]>>(`${BASE}/${id}/history`).then((r) => r.data),

  saveExpected: (orderServiceId: string, payload: ExpectedCollectionPayload): Promise<Collection> =>
    api.post<ApiResource<Raw>>(`/order-services/${orderServiceId}/collection`, payload).then((r) => mapCollection(r.data)),

  validate: (declarationId: string): Promise<CollectionDeclaration> =>
    api.post<ApiResource<Raw>>(`/collection-declarations/${declarationId}/validate`).then((r) => mapDeclaration(r.data)),

  reject: (declarationId: string, reason: string): Promise<CollectionDeclaration> =>
    api.post<ApiResource<Raw>>(`/collection-declarations/${declarationId}/reject`, { reason }).then((r) => mapDeclaration(r.data)),

  /** Un justificatif : route authentifiée, d'où le client plutôt qu'un `src` nu. */
  document: (path: string) => api.blob(path),
}
