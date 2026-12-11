import type { ApprovedRegularization, RegularizationMovement, RegularizationRequest, RegularizeEffect } from './regularization'

export interface AnomalyStatus {
  code: string
  label: string
  final: boolean
}

export interface CodeLabel {
  code: string
  label: string
}

export interface PersonRef {
  id: string
  name: string
}

/** Une ligne de `GET /package-anomalies` (`PackageAnomalyResource`). */
export interface PackageAnomalyRow {
  id: string
  status: AnomalyStatus
  type: CodeLabel
  source: 'tour_return' | 'manual' | 'reception'
  reason: string | null
  openedAt: string
  openedBy: PersonRef | null
  resolvedAt: string | null
  resolvedBy: PersonRef | null
  resolution: string | null
  version: number
  /** Le dépôt a confirmé le colis pendant l'enquête : un fait, à côté du statut, que seul un responsable tranche. */
  foundAtDepot: boolean
  package: {
    id: string
    barcode: string | null
    reference: string | null
    description: string | null
    status: string | null
    orderId: string
    orderNumber: string | null
    customer: { code: string; name: string } | null
  } | null
  tour: { id: string; tourNumber: string; tourDate: string | null } | null
  depot: { id: string; name: string } | null
}

/** L'état comptable d'un article du colis : voir `PackageStockLinks`. */
export type StockLineState = 'untracked' | 'consumed' | 'tracked'

export interface AnomalyStockLine {
  orderLineId: string
  articleCode: string | null
  name: string | null
  quantity: string
  state: StockLineState
  stockItemId: string | null
  quantityOnHand: string | null
  reservedQuantity: string | null
  availableQuantity: string | null
  consumedQuantity: string | null
  /** Ce que ce colis a déjà retiré de cette ligne par une correction approuvée. */
  approvedQuantity: string | null
}

export interface AnomalyNote {
  id: string
  note: string
  createdAt: string
  author: PersonRef | null
}

export interface AnomalyReturnLine {
  id: string
  tourId: string | null
  tourNumber: string | null
  unloadedAt: string | null
  unloadCondition: string | null
  unloadReason: string | null
  confirmedAt: string | null
  confirmCondition: string | null
  confirmReason: string | null
  locationCode: string | null
  reconciledAt: string | null
  missing: boolean
}

export interface AnomalyHistoryEntry {
  id: string
  kind: 'audit' | 'tracking'
  at: string
  action: string
  entityType?: string
  userName?: string | null
  reason?: string | null
  status?: string | null
  description?: string | null
  oldValues?: Record<string, unknown> | null
  newValues?: Record<string, unknown> | null
}

export type AnomalyAction = 'note' | 'found' | 'regularize' | 'reappear' | 'reintegrate'

export type ReintegrationState = 'none' | 'waiting' | 'delivered' | 'covered' | 'available' | 'done'

export interface AnomalyReintegrationView {
  state: ReintegrationState
  /** Ce que les corrections approuvées ont retiré, pas encore réintégré. */
  articles: ApprovedRegularization[]
  done: Array<{ id: string; articleCode: string | null; quantity: string; locationCode: string | null; stockMovementId: string | null; reason: string; authorName: string | null; createdAt: string | null }>
}

/** `GET /package-anomalies/{id}` (`PackageAnomalyDetailResource`). */
export interface PackageAnomalyDetail extends PackageAnomalyRow {
  servicePackageId: string | null
  stockLocation: { id: string; code: string } | null
  availableActions: AnomalyAction[]
  stock: {
    operational: { available: boolean; heldByAnomaly: boolean; locationCode: string | null }
    lines: AnomalyStockLine[]
  }
  regularization: { requests: RegularizationRequest[]; movements: RegularizationMovement[] }
  /** Par article, ce que ce colis a déjà retiré du solde, toutes anomalies confondues. */
  approvedRegularization: ApprovedRegularization[]
  /** Où en est le stock d'un colis retrouvé (`ReintegrationView`). */
  reintegration: AnomalyReintegrationView
  /** Ce que régulariser ferait, dit avant ce geste irréversible ; null hors enquête. */
  regularizeEffect: RegularizeEffect | null
  notes: AnomalyNote[]
  returnLines: AnomalyReturnLine[]
  history: AnomalyHistoryEntry[]
}

export interface PackageAnomalySettings {
  statuses: AnomalyStatus[]
  types: CodeLabel[]
  manualTypes: CodeLabel[]
  conditions: CodeLabel[]
  depots: Array<{ id: string; name: string }>
  tours: Array<{ id: string; tourNumber: string }>
}

export interface PackageAnomalyFilters {
  search?: string
  status?: string
  type?: string
  depotId?: string
  tourId?: string
  from?: string
  to?: string
  page: number
  perPage: number
}

/** Un colis à signaler : `GET /package-anomalies/packages`. */
export interface AnomalyPackageOption {
  id: string
  barcode: string | null
  reference: string | null
  description: string | null
  orderNumber: string | null
  customerName: string | null
  hasOpenAnomaly: boolean
}

export interface OpenAnomalyPayload {
  packageId: string
  type: string
  reason: string
}

export interface FoundPayload {
  reason: string
  stockLocationId?: string | null
  condition?: string | null
  version?: number
}
