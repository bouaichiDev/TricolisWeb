export type Presence = 'expected' | 'received' | 'missing'
export type Condition = 'unknown' | 'intact' | 'damaged' | 'refused'

export interface ReceptionCounts {
  total: number
  expected: number
  received: number
  missing: number
  damaged: number
  /** Présentés mais refusés : ils n'entrent pas au dépôt. */
  refused?: number
}

/** Une réception créée par l'import : le back-office la constate, jamais ne la crée. */
export interface Reception {
  id: string
  externalNumber: string
  displayNumber: string
  status: string
  statusLabel: string | null
  customer?: { id: string; code: string; name: string }
  depot?: { id: string; name: string }
  expectedAt: string | null
  closedAt: string | null
  counts?: ReceptionCounts
  version: number
}

export interface ReceptionPackage {
  id: string
  packageId: string
  barcode: string | null
  reference: string | null
  description: string | null
  orderNumber: string | null
  presence: Presence
  condition: Condition
  status: string
  statusLabel: string | null
  comment: string | null
  checkedAt: string | null
  checkedBy: string | null
  version: number
}

export interface ReceptionFilters {
  page: number
  perPage: number
  search?: string
  depotId?: string
  customerId?: string
  status?: string
}

/** Constat d'un colis, par code scanné ou par ligne ; `expectedVersion` détecte un conflit. */
export interface CheckPayload {
  packageBarcode?: string
  receptionPackageId?: string
  presence: Exclude<Presence, 'expected'>
  condition: Condition
  comment?: string | null
  /** Cause codée d'un dommage (`receptions.damage_causes`). */
  causeCode?: string | null
  expectedVersion?: number
}

/** Une cause de dommage du référentiel serveur. « Autre » exige un commentaire. */
export interface DamageCause {
  code: string
  label: string
  requiresComment: boolean
}

export interface DepotUser {
  id: string
  depotId: string
  organizationUserId: string
  user: { id: string; firstName: string; lastName: string; email: string } | null
  createdAt: string | null
}
