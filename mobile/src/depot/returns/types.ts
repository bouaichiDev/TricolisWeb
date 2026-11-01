import type { ReturnCodes, ReturnCondition } from '@/driver/returns/types'

export type { ReturnCondition }

/** Un colis attendu ou revenu d'une tournée, vu du dépôt (`ReturnRows::line`). */
export interface ReturnLineRow {
  [key: string]: unknown
  servicePackageId: string
  packageId: string | null
  barcode: string | null
  customer: { code: string | null; name: string | null }
  orderNumber: string | null
  /** Code du référentiel `order_service_package`. */
  status: string
  /** Scan du chauffeur au déchargement (absent : pas scanné). */
  unloadCondition: string | null
  unloadReason: string | null
  unloadedAt: string | null
  /** Confirmation physique du dépôt (absente : pas confirmé). */
  confirmedAt: string | null
  confirmCondition: string | null
  confirmReason: string | null
  locationCode: string | null
  /** Non retrouvé à la clôture : il attend toujours sa confirmation. */
  missing?: boolean
}

/** Le retour d'une tournée à rapprocher au dépôt (`ReturnRows::tour`), servi entier (`tourReturns`). */
export interface TourReturnRow {
  [key: string]: unknown
  /** L'identifiant de la tournée. */
  id: string
  tourNumber: string
  tourDate: string | null
  tourStatus: string
  actualStartAt?: string | null
  /** Le serveur dit si la clôture est possible maintenant ; absent d'un cache ancien, rien n'est deviné. */
  closable?: boolean
  driverName: string | null
  vehicle: string | null
  /** Fin du déchargement déclarée par le chauffeur. */
  submittedAt: string | null
  submissionReason: string | null
  /** Clôture par le dépôt. */
  reconciledAt: string | null
  version: number | null
  lines: ReturnLineRow[]
}

/** Les codes du retour (`settings.returns`…). */
export type DepotReturnCodes = ReturnCodes

/** La confirmation d'un colis vue de l'appareil : en attente d'envoi, ou refusée par le serveur. */
export type ConfirmState =
  | { kind: 'pending'; operationId: string; condition: string; reason: string | null; locationCode: string | null }
  | { kind: 'refused'; operationId: string; message: string | null }

/** À confirmer ; confirmé par le serveur ; confirmé avec un écart (état différent, pas scanné par le chauffeur). */
export type LineGroup = 'toConfirm' | 'confirmed' | 'discrepancies'

export type Discrepancy = 'conditionMismatch' | 'notScanned'

export interface ReturnLineView extends ReturnLineRow {
  local: ConfirmState | null
  group: LineGroup
  /** Écarts constatés par le serveur (confirmation reçue). */
  discrepancies: Discrepancy[]
}

/** `open` : à rapprocher ; `closing` : clôture en attente d'envoi ; `closed` : clôturé (servi ou accusé). */
export type ReturnStep = 'open' | 'closing' | 'closed'

export interface ReturnProgress {
  /** Colis attendus en retour (toutes les lignes). */
  expected: number
  /** Scannés par le chauffeur au déchargement. */
  unloaded: number
  /** Confirmés par le serveur. */
  confirmed: number
  /** Confirmations en attente d'envoi. */
  waiting: number
  discrepancies: number
}

export interface ReturnView extends TourReturnRow {
  depotId: string
  codes: DepotReturnCodes
  lineViews: ReturnLineView[]
  groups: Record<LineGroup, ReturnLineView[]>
  progress: ReturnProgress
  step: ReturnStep
  /** La dernière clôture, refusée par le serveur (message). */
  closeRefused: string | null
  /** Clôturé, mais un colis non retrouvé attend encore sa confirmation : le serveur le sert toujours. */
  closedWithMissing: boolean
}

/** Pourquoi la clôture n'est pas possible : tournée pas partie, chauffeur pas déclaré, ou cache d'avant `closable`. */
export type CloseBlock = 'notDeparted' | 'driverNotDone' | 'sync'

/**
 * Les écarts que la clôture constatera, calculés sur l'appareil en comptant
 * les confirmations en attente (elles partent avant la clôture).
 */
export interface CloseReport {
  /** Attendus en retour, ni confirmés ni en attente : la clôture exige un motif. */
  missing: ReturnLineView[]
  conditionMismatch: ReturnLineView[]
  notScanned: ReturnLineView[]
  waiting: number
  /** Pourquoi la clôture n'est pas possible maintenant (`closable`) ; `null` : elle l'est. */
  blocked: CloseBlock | null
}

export interface ConfirmInput {
  condition: string
  reason: string | null
  /** Emplacement où ranger le colis (facultatif) : code ou code-barres d'un emplacement du dépôt. */
  locationCode: string | null
  photos: { path: string; sha256: string }[]
}

/** Ce qu'un scan trouve dans le retour ; seul `ok` mène à une confirmation. */
export type ReturnScan =
  | { kind: 'ok'; line: ReturnLineView }
  | { kind: 'unknown' }
  | { kind: 'ambiguous' }
  | { kind: 'already'; line: ReturnLineView }
  | { kind: 'notExpected'; line: ReturnLineView }
