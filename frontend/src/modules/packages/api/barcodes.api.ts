import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

/** Un code-barres alternatif d'un colis (code externe), actif ou désactivé : l'historique est gardé. */
export interface PackageBarcode {
  id: string
  code: string
  status: 'active' | 'inactive'
  reason: string | null
  createdAt: string | null
  deactivatedAt: string | null
}

export const barcodesApi = {
  list: (packageId: string) => api.get<ApiResource<PackageBarcode[]>>(`/packages/${packageId}/barcodes`).then((r) => r.data),
  add: (packageId: string, input: { code: string; reason?: string | null }) =>
    api.post<ApiResource<PackageBarcode>>(`/packages/${packageId}/barcodes`, input).then((r) => r.data),
  deactivate: (packageId: string, id: string, reason: string) =>
    api.post<ApiResource<PackageBarcode>>(`/packages/${packageId}/barcodes/${id}/deactivate`, { reason }).then((r) => r.data),
}
