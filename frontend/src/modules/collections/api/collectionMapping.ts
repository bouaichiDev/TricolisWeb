import type {
  Collection,
  CollectionDeclaration,
  CollectionDocument,
  CollectionFilters,
  CollectionSummary,
  DeclarationStatus,
} from '../types/collection'

type Raw = Record<string, unknown>

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value : null)
const amount = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value) : '0.00')
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const STATUSES: DeclarationStatus[] = ['declared', 'validated', 'rejected']

/** Le client ajoute déjà `/api/v1` : l'URL reçue (relative ou absolue) en est débarrassée. */
export function documentPath(url: unknown, declarationId: string, documentId: string): string {
  const path = typeof url === 'string' ? url.replace(/^https?:\/\/[^/]+/, '').replace(/^\/api\/v1(?=\/)/, '') : ''

  return path !== '' ? path : `/collection-declarations/${declarationId}/documents/${documentId}`
}

function mapDocument(raw: Raw, declarationId: string): CollectionDocument {
  const id = String(raw.id)

  return {
    id,
    fileName: text(raw.fileName) ?? id,
    mimeType: text(raw.mimeType) ?? 'application/octet-stream',
    size: typeof raw.size === 'number' ? raw.size : 0,
    documentType: text(raw.documentType),
    url: documentPath(raw.url, declarationId, id),
  }
}

export function mapDeclaration(raw: Raw): CollectionDeclaration {
  const id = String(raw.id)
  const status = STATUSES.includes(raw.status as DeclarationStatus) ? (raw.status as DeclarationStatus) : 'declared'

  return {
    id,
    collectionId: String(raw.collectionId ?? ''),
    amount: amount(raw.amount),
    currencyCode: text(raw.currencyCode) ?? '',
    method: text(raw.method) ?? '',
    methodLabel: text(raw.methodLabel),
    reference: text(raw.reference),
    status,
    driverId: text(raw.driverId),
    driverName: text(raw.driverName),
    declaredBy: text(raw.declaredBy),
    declaredByName: text(raw.declaredByName),
    declaredAtDevice: text(raw.declaredAtDevice),
    declaredAt: text(raw.declaredAt),
    operationId: text(raw.operationId),
    validatedBy: text(raw.validatedBy),
    validatedByName: text(raw.validatedByName),
    validatedAt: text(raw.validatedAt),
    rejectedBy: text(raw.rejectedBy),
    rejectedByName: text(raw.rejectedByName),
    rejectedAt: text(raw.rejectedAt),
    rejectionReason: text(raw.rejectionReason),
    possibleDuplicate: raw.possibleDuplicate === true,
    documents: list(raw.documents).map((document) => mapDocument(document, id)),
    createdAt: text(raw.createdAt),
  }
}

export function mapCollection(raw: Raw): Collection {
  const totals = (raw.totals ?? {}) as Raw
  const flags = (raw.flags ?? {}) as Raw

  return {
    id: String(raw.id),
    orderServiceId: String(raw.orderServiceId ?? ''),
    orderService: (raw.orderService as Collection['orderService']) ?? null,
    tour: (raw.tour as Collection['tour']) ?? null,
    expectedAmount: amount(raw.expectedAmount),
    currencyCode: text(raw.currencyCode) ?? '',
    beneficiary: text(raw.beneficiary),
    reference: text(raw.reference),
    status: text(raw.status) ?? 'pending',
    totals: {
      expected: amount(totals.expected ?? raw.expectedAmount),
      declared: amount(totals.declared),
      validated: amount(totals.validated),
      rejected: amount(totals.rejected),
      remaining: amount(totals.remaining),
      settled: totals.settled === true,
    },
    flags: { pendingReview: flags.pendingReview === true, gap: flags.gap === true, possibleDuplicate: flags.possibleDuplicate === true },
    declarations: list(raw.declarations).map(mapDeclaration),
    createdBy: text(raw.createdBy),
    createdAt: text(raw.createdAt),
    updatedAt: text(raw.updatedAt),
  }
}

export function mapSummary(raw: Raw): CollectionSummary {
  return {
    count: Number(raw.count ?? 0),
    pendingReview: Number(raw.pendingReview ?? 0),
    gaps: Number(raw.gaps ?? 0),
    possibleDuplicates: Number(raw.possibleDuplicates ?? 0),
    totals: list(raw.totals).map((line) => ({
      currencyCode: text(line.currencyCode) ?? '',
      count: Number(line.count ?? 0),
      expected: amount(line.expected),
      declared: amount(line.declared),
      validated: amount(line.validated),
      remaining: amount(line.remaining),
    })),
  }
}

export type CollectionQuery = Record<string, string | number | undefined>

/**
 * Les filtres tels que Laravel les lit. Un drapeau ne part qu'à `1` : `0` voudrait dire « sans
 * écart », ce que l'écran ne propose pas. La période ne part que bornée.
 */
export function buildCollectionQuery(filters: Partial<CollectionFilters>, paged = true): CollectionQuery {
  const bounded = Boolean(filters.from || filters.to)

  return {
    search: filters.search || undefined,
    customerId: filters.customerId || undefined,
    orderId: filters.orderId || undefined,
    orderServiceId: filters.orderServiceId || undefined,
    driverId: filters.driverId || undefined,
    providerId: filters.providerId || undefined,
    status: filters.status || undefined,
    periodField: bounded ? (filters.periodField ?? 'created_at') : undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
    pendingReview: filters.pendingReview ? 1 : undefined,
    gap: filters.gap ? 1 : undefined,
    possibleDuplicate: filters.possibleDuplicate ? 1 : undefined,
    page: paged ? filters.page : undefined,
    perPage: paged ? filters.perPage : undefined,
    sort: paged ? filters.sort : undefined,
    direction: paged ? filters.direction : undefined,
  }
}
