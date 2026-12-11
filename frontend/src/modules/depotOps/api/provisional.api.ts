import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

/** Un colis physique arrivé sans fiche, enregistré au dépôt, en attente de rapprochement (objectif 3). */
export interface ProvisionalPackage {
  id: string
  barcode: string
  externalCode: string | null
  status: 'pending' | 'reconciled'
  depot: { id: string; name: string } | null
  reception: { id: string; externalNumber: string } | null
  customer: { id: string; name: string } | null
  description: string | null
  weight: number | null
  condition: string
  reason: string
  location: string | null
  package: { id: string; barcode: string } | null
  createdAt: string | null
  reconciledAt: string | null
}

export type ReconcileInput = { mode: 'existing'; packageCode: string } | { mode: 'create'; receptionId: string; orderId: string }

export const provisionalApi = {
  list: (status: 'pending' | 'reconciled') => api.get<ApiResource<ProvisionalPackage[]>>('/provisional-packages', { query: { status } }).then((r) => r.data),
  reconcile: (id: string, input: ReconcileInput) => api.post<ApiResource<ProvisionalPackage>>(`/provisional-packages/${id}/reconcile`, input).then((r) => r.data),
}
