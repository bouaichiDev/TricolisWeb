import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

/** Un colis d'un retrait attendu. */
export interface PickupPackage { servicePackageId: string; barcode: string | null; handedOver: boolean; atDepot: boolean; locationCode: string | null }

export interface PickupDue { id: string; orderNumber: string | null; customerName: string | null; contactName: string | null; packages: PickupPackage[] }

export interface PickupDone {
  id: string; depot: string | null; orderNumber: string | null; recipientName: string; recipientRole: string; identityType: string | null
  status: 'complete' | 'partial'; handed: number; missing: number; missingReason: string | null; pickedUpAt: string | null
}

export interface TransferLine { id: string; barcode: string | null; status: string; locationCode: string | null; arrival: { presence: string; condition: string } | null }

export interface Transfer {
  id: string; reference: string; status: 'preparing' | 'shipped' | 'cancelled'; received: boolean; fromDepotName: string | null; toDepotName: string | null
  transport: string | null; shippedAt: string | null; createdAt: string | null; lines: TransferLine[]
}

export interface InventorySession {
  id: string; reference: string; depot?: string | null; scope: 'depot' | 'zone' | 'location'; zoneCode: string | null; locationCode: string | null
  status: 'open' | 'submitted' | 'validated' | 'rejected'; startedAt: string | null; submittedAt: string | null; decidedAt: string | null; decisionNote: string | null; scanCount: number
}

interface ReportRow { packageId: string | null; barcode: string | null; code?: string; expectedLocation?: string | null; scannedLocation?: string | null; reason?: string; scans?: number }

export interface InventoryReport {
  counts: Record<'expected' | 'scanned' | 'found' | 'misplaced' | 'missing' | 'unexpected' | 'duplicates', number>
  found: ReportRow[]; misplaced: ReportRow[]; missing: ReportRow[]; unexpected: ReportRow[]; duplicates: ReportRow[]
}

export const depotFlowsApi = {
  pickups: () => api.get<ApiResource<{ due: PickupDue[]; done: PickupDone[] }>>('/depot-pickups').then((r) => r.data),
  transfers: (status?: string) => api.get<ApiResource<Transfer[]>>('/depot-transfers', { query: { status } }).then((r) => r.data),
  inventories: (status?: string) => api.get<ApiResource<InventorySession[]>>('/package-inventories', { query: { status } }).then((r) => r.data),
  inventory: (id: string) => api.get<ApiResource<InventorySession & { report: InventoryReport }>>(`/package-inventories/${id}`).then((r) => r.data),
  decide: (id: string, decision: 'validate' | 'reject', note: string | null) =>
    api.post<ApiResource<InventorySession & { report: InventoryReport }>>(`/package-inventories/${id}/decide`, { decision, note }).then((r) => r.data),
}
