import { api } from '@/shared/api/client'
import type { ApiCollection, ApiResource } from '@/shared/api/types'

import type {
  AnomalyPackageOption,
  FoundPayload,
  OpenAnomalyPayload,
  PackageAnomalyDetail,
  PackageAnomalyFilters,
  PackageAnomalyRow,
  PackageAnomalySettings,
} from '../types/packageAnomaly'

const BASE = '/package-anomalies'

/** Le serveur tranche chaque geste : l'état, les droits, et 409 si l'anomalie a changé (`version`). */
export const packageAnomaliesApi = {
  list: (filters: PackageAnomalyFilters) => api.get<ApiCollection<PackageAnomalyRow>>(BASE, { query: { ...filters } }),

  settings: () => api.get<ApiResource<PackageAnomalySettings>>(`${BASE}/settings`).then((r) => r.data),

  get: (id: string) => api.get<ApiResource<PackageAnomalyDetail>>(`${BASE}/${id}`).then((r) => r.data),

  locations: (id: string) => api.get<ApiResource<Array<{ id: string; code: string }>>>(`${BASE}/${id}/locations`).then((r) => r.data),

  searchPackages: (search: string) => api.get<ApiResource<AnomalyPackageOption[]>>(`${BASE}/packages`, { query: { search } }).then((r) => r.data),

  open: (payload: OpenAnomalyPayload) => api.post<ApiResource<PackageAnomalyDetail>>(BASE, payload).then((r) => r.data),

  addNote: (id: string, payload: { note: string; version?: number }) =>
    api.post<ApiResource<PackageAnomalyDetail>>(`${BASE}/${id}/notes`, payload).then((r) => r.data),

  found: (id: string, payload: FoundPayload) => api.post<ApiResource<PackageAnomalyDetail>>(`${BASE}/${id}/found`, payload).then((r) => r.data),

  regularize: (id: string, payload: { reason: string; version?: number }) =>
    api.post<ApiResource<PackageAnomalyDetail>>(`${BASE}/${id}/regularize`, payload).then((r) => r.data),

  reintegrate: (id: string, payload: { reason: string; stockLocationId: string; version?: number }) =>
    api.post<ApiResource<PackageAnomalyDetail>>(`${BASE}/${id}/reintegrate`, payload).then((r) => r.data),
}
