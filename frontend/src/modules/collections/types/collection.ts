/**
 * Encaissements — formes de `/collections` et `/collection-declarations`.
 *
 * Les montants restent des chaînes à deux décimales : convertis seulement pour l'affichage. Un
 * montant déclaré est provisoire ; seul `totals.settled` dit qu'un encaissement est réglé.
 */
export type DeclarationStatus = 'declared' | 'validated' | 'rejected'

export interface CollectionDocument {
  id: string
  fileName: string
  mimeType: string
  size: number
  documentType: string | null
  /** Chemin relatif au client HTTP (sans `/api/v1`), prêt pour `api.blob`. */
  url: string
}

export interface CollectionDeclaration {
  id: string
  collectionId: string
  amount: string
  currencyCode: string
  method: string
  methodLabel: string | null
  reference: string | null
  status: DeclarationStatus
  driverId: string | null
  driverName: string | null
  declaredBy: string | null
  declaredByName: string | null
  declaredAtDevice: string | null
  declaredAt: string | null
  operationId: string | null
  validatedBy: string | null
  validatedByName: string | null
  validatedAt: string | null
  rejectedBy: string | null
  rejectedByName: string | null
  rejectedAt: string | null
  rejectionReason: string | null
  possibleDuplicate: boolean
  documents: CollectionDocument[]
  createdAt: string | null
}

export interface CollectionOrderService {
  id: string
  number: string | null
  status: string | null
  orderId: string | null
  orderNumber: string | null
  customerId: string | null
  customerName: string | null
}

export interface CollectionTour {
  id: string
  number: string | null
  date: string | null
  driverId: string | null
  driverName: string | null
  providerId: string | null
  providerName: string | null
}

export interface CollectionTotals {
  expected: string
  declared: string
  validated: string
  rejected: string
  remaining: string
  settled: boolean
}

export interface CollectionFlags {
  pendingReview: boolean
  gap: boolean
  possibleDuplicate: boolean
}

export interface Collection {
  id: string
  orderServiceId: string
  orderService: CollectionOrderService | null
  tour: CollectionTour | null
  expectedAmount: string
  currencyCode: string
  beneficiary: string | null
  reference: string | null
  status: string
  totals: CollectionTotals
  flags: CollectionFlags
  declarations: CollectionDeclaration[]
  createdBy: string | null
  createdAt: string | null
  updatedAt: string | null
}

export interface CurrencyTotals {
  currencyCode: string
  count: number
  expected: string
  declared: string
  validated: string
  remaining: string
}

export interface CollectionSummary {
  count: number
  pendingReview: number
  gaps: number
  possibleDuplicates: number
  totals: CurrencyTotals[]
}

export interface CodeLabel {
  code: string
  label: string
}

export interface CollectionSettings {
  methods: CodeLabel[]
  statuses: CodeLabel[]
  declarationStatuses: CodeLabel[]
  duplicateWindowMinutes: number
}

export interface CollectionHistoryEntry {
  id: string
  action: string
  entityType: 'order_service_collection' | 'collection_declaration' | string
  entityId: string
  userId: string | null
  userName: string | null
  oldValues: Record<string, unknown> | null
  newValues: Record<string, unknown> | null
  createdAt: string
}

export type PeriodField = 'created_at' | 'declared_at'

export interface CollectionFilters {
  search?: string
  customerId?: string
  orderId?: string
  orderServiceId?: string
  driverId?: string
  providerId?: string
  status?: string
  periodField?: PeriodField
  from?: string
  to?: string
  pendingReview?: boolean
  gap?: boolean
  possibleDuplicate?: boolean
  page: number
  perPage: number
  sort?: 'created_at' | 'updated_at' | 'expected_amount' | 'status'
  direction?: 'asc' | 'desc'
}

export interface ExpectedCollectionPayload {
  expectedAmount: string
  beneficiary: string | null
  reference: string | null
  currencyCode?: string
}
