import type { TourLineRow, TourRow } from '@/depot/tours/types'

/** Un état constaté au déchargement (`settings.returns.conditions`). */
export interface ReturnCondition {
  code: string
  label: string
  requiresReason: boolean
}

/**
 * Les codes du retour, tous servis par l'API (`settings.returns`, `loading`,
 * `delivery`, `preparation`) : aucun n'est écrit en dur dans l'application.
 */
export interface ReturnCodes {
  /** Se déchargent (chargé, refusé, non livré). */
  returnable: string[]
  unloaded: string
  returned: string
  loaded: string
  delivered: string
  conditions: ReturnCondition[]
  /** Statuts de tournée qui disent à eux seuls qu'elle est partie, ou terminée (absents d'un référentiel ancien : seule l'heure de départ le dit). */
  departedTourStatuses: string[]
  terminalTourStatuses: string[]
  /** Les états ordinaires d'un colis pas encore chargé (à préparer, prêt) : ni dans le camion, ni une exception. */
  beforeLoading: string[]
  /** Les codes du retour sont servis (référentiel à jour). */
  known: boolean
}

/** Le retour de la tournée tel que le serveur le sert (`TourRows::tour`). */
export interface TourReturn {
  submittedAt: string | null
  reconciledAt: string | null
}

/** Le déchargement d'un colis vu de l'appareil : en attente d'envoi, ou refusé par le serveur. Accepté, c'est la ligne du serveur qui le dit. */
export type UnloadState =
  | { kind: 'pending'; operationId: string; condition: string; reason: string | null }
  | { kind: 'refused'; operationId: string; message: string | null }

export interface TruckLine extends TourLineRow {
  /** L'état affiché : celui du serveur, recouvert des gestes de l'appareil (chargement, livraison, déchargement). */
  shown: string
  /** Un geste de l'appareil sur ce colis attend l'envoi : rien n'est confirmé. */
  pending: boolean
  unload: UnloadState | null
}

export type GroupKey = 'toDeliver' | 'toReturn' | 'exceptions' | 'unloaded' | 'returned'

/**
 * Le retour vu par le chauffeur : `open` (rien déclaré), `pending` (fin du
 * déchargement en attente d'envoi), `submitted` (déclarée au serveur, à
 * confirmer par le dépôt), `closed` (clôturé par le dépôt).
 */
export type ReturnStep = 'open' | 'pending' | 'submitted' | 'closed'

export interface TruckInventory {
  tour: TourRow & { return?: TourReturn | null }
  codes: ReturnCodes
  lines: TruckLine[]
  groups: Record<GroupKey, TruckLine[]>
  /** Encore dans le camion (à livrer, à retourner) : la fin du déchargement exige alors un motif. */
  remaining: TruckLine[]
  /** Restés chez le chauffeur précédent (`custody`) : pas dans ce camion, hors de tous les groupes. */
  stranded: TruckLine[]
  delivered: number
  step: ReturnStep
  /** La dernière fin du déchargement, refusée par le serveur (message). */
  submitRefused: string | null
  /** La tournée est partie (ou son départ est écrit sur l'appareil) : la fin du déchargement se déclare. */
  departed: boolean
}

export interface UnloadInput {
  condition: string
  reason: string | null
  photos: { path: string; sha256: string }[]
}

/** Ce qu'un scan trouve dans le camion ; seul `ok` mène à un déchargement. */
export type ScanResult =
  | { kind: 'ok'; line: TruckLine }
  | { kind: 'unknown' }
  | { kind: 'ambiguous' }
  | { kind: 'already'; line: TruckLine }
  | { kind: 'notInTruck'; line: TruckLine }
