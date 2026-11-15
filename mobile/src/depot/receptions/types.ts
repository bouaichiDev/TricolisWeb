import type { ExceptionView } from './exceptions'

/** Une réception telle que le serveur la sert (`ReceptionRows`). */
export interface ReceptionRow {
  [key: string]: unknown
  id: string
  externalNumber: string
  displayNumber: string
  status: string
  customer: { code: string | null; name: string | null }
  depotId: string
  expectedAt: string | null
  closedAt: string | null
  version: number
}

export type Presence = 'expected' | 'received' | 'missing'
export type Condition = 'unknown' | 'intact' | 'damaged' | 'refused'

/** Un colis d'une réception, tel que le serveur le sert. */
export interface ReceptionPackageRow {
  [key: string]: unknown
  id: string
  receptionId: string
  /** Le colis (fiche du stock) ; absent d'une ligne reçue avant son ajout. */
  packageId?: string
  /** Sa commande : on regroupe et on filtre par commande. Absente d'une ligne reçue avant son ajout. */
  order?: { id: string; number: string | null } | null
  barcode: string | null
  reference: string | null
  description: string | null
  presence: Presence
  condition: Condition
  status: string
  comment: string | null
  checkedAt: string | null
  version: number
  /** L'anomalie non résolue du colis (celle qu'ouvre un constat « endommagé ») ; absente d'une ligne reçue avant son ajout. */
  anomaly?: ServedAnomaly | null
}

/** Une anomalie de colis telle que le serveur la sert sur la ligne (`ReceptionRows::package`). */
export interface ServedAnomaly {
  id: string
  type: string
  label: string
  status: string
}

export interface Finding {
  presence: Exclude<Presence, 'expected'>
  condition: Condition
  comment: string | null
  /** La cause codée d'un dommage (`settings.receptions.damageCauses`), obligatoire pour un colis endommagé. */
  causeCode?: string | null
}

/**
 * Ce que l'appareil sait de plus que le serveur sur un colis : un constat en
 * attente d'envoi, ou un constat refusé en conflit (avec l'état serveur).
 */
export type LocalState =
  | { kind: 'pending'; operationId: string; proposed: Finding }
  | { kind: 'conflict'; operationId: string; proposed: Finding; server: Partial<ReceptionPackageRow>; message: string | null }
  /** Le dernier constat de l'agent, refusé par le serveur : l'état serveur reste, le colis se reconstate. */
  | { kind: 'rejected'; operationId: string; message: string | null }

export interface PackageView extends ReceptionPackageRow {
  local: LocalState | null
}

export interface Progress {
  total: number
  received: number
  missing: number
  damaged: number
  /** Colis dont le constat attend l'envoi. */
  waiting: number
  conflicts: number
}

export interface ReceptionView extends ReceptionRow {
  packages: PackageView[]
  progress: Progress
  /** Opérations de cette réception pas encore acceptées (clôture comprise). */
  pendingOperations: string[]
  /** Une clôture attend l'envoi : on ne clôture ni ne constate plus. */
  closing: boolean
  /** La dernière clôture demandée est en conflit avec l'état serveur. */
  closeConflict: { operationId: string; server: Partial<ReceptionRow>; message: string | null } | null
  /** Colis inconnus signalés encore ouverts : servis par le serveur, ou en attente d'envoi. */
  exceptions: ExceptionView[]
}
