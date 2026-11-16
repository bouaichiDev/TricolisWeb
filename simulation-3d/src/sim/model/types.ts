/**
 * Modèle de l'état simulé.
 *
 * Rien ici n'est lu ni écrit dans la base Tricolis : c'est un double fictif,
 * calqué sur les modèles du backend (voir README.md, « Cohérence
 * métier ») pour que la démonstration ne contredise pas le produit.
 */
import type { Phase } from './phases'

/** Localisation physique : un objet n'a jamais qu'une seule localisation. */
export type Loc =
  | { kind: 'none' }
  | { kind: 'place'; place: string; slot: number }
  | { kind: 'vehicle'; vehicle: string; slot: number }
  | { kind: 'pallet'; pallet: string; slot: number }
  | { kind: 'rack'; code: string; slot: number }

/** Statut d'une ligne `order_service_packages` (cycle de vie réel du colis). */
export type LineStatus =
  | 'pending' | 'prepared' | 'loaded' | 'delivered' | 'missing' | 'damaged'
  | 'refused' | 'not_delivered' | 'unloaded' | 'returned'

export interface ReceptionLine {
  reception: string
  presence: 'expected' | 'received' | 'missing'
  condition: 'unknown' | 'intact' | 'damaged' | 'refused'
  status: 'pending' | 'checked'
}

export interface PackageState {
  id: string
  reference: string
  barcode: string
  orderId: string | null
  provisional: boolean
  size: 'S' | 'M' | 'L'
  loc: Loc
  phase: Phase
  line: LineStatus | null
  reception: ReceptionLine | null
  /** Codes externes associés (`package_barcodes`). */
  aliases: string[]
  /** Étiquette visible sur le carton : code Tricolis ou code externe illisible. */
  label: 'tricolis' | 'external' | 'none'
  /** Code imprimé sur l'étiquette externe (transporteur amont), s'il y en a une. */
  externalLabel?: string
  damaged: boolean
  /**
   * Place que le système attribue au colis alors qu'il n'y est pas
   * physiquement (colis attendu non arrivé, introuvable à l'inventaire).
   * Rendue en pointillés, jamais comme un colis réel.
   */
  ghost: Loc | null
}

export interface PalletState {
  id: string
  reference: string
  status: 'active' | 'dismantled'
  depot: string
  loc: Loc
}

export interface VehicleState {
  id: string
  node: string
  cargoOpen: boolean
}

export interface ActorState {
  id: string
  /** Repère de `SPOTS`, `vehicle:<id>` (dans la cabine) ou `hidden`. */
  spot: string
}

/** Document métier (commande, tournée, réception, transfert…) affiché dans l'inspecteur. */
export interface RecordState {
  id: string
  type: RecordType
  reference: string
  status: string
  fields: Record<string, string>
}

export type RecordType =
  | 'order' | 'service' | 'tour' | 'stop' | 'reception' | 'transfer' | 'pickup'
  | 'inventory' | 'anomaly' | 'claim' | 'collection' | 'pod' | 'exception' | 'execution'

export interface SimEvent {
  step: number
  clock: string
  code: string
  label: string
  entities: string[]
  tone: 'info' | 'success' | 'warning' | 'danger'
}

export interface World {
  clock: string
  packages: Record<string, PackageState>
  pallets: Record<string, PalletState>
  vehicles: Record<string, VehicleState>
  actors: Record<string, ActorState>
  doors: Record<string, boolean>
  records: Record<string, RecordState>
  events: SimEvent[]
  /** Objets mis en évidence pendant l'étape (écart, anomalie…). */
  highlights: string[]
  /** Colis scannés pendant l'étape (animation de scan). */
  scans: string[]
  /** Bulles d'information posées dans la scène pour l'étape. */
  callouts: Callout[]
}

export interface Callout {
  id: string
  /** Identifiant d'un lieu (`PLACES`), d'un emplacement ou d'un objet. */
  anchor: string
  text: string
  tone: 'info' | 'success' | 'warning' | 'danger'
}

export type Op = (w: World, step: number) => void

export type StepPanel =
  | { kind: 'order'; recordId: string }
  | { kind: 'tour'; recordId: string }
  | { kind: 'label'; packageId: string; reason: string }
  | { kind: 'photo'; packageId: string; cause: string }
  | { kind: 'decision'; title: string; options: Array<{ label: string; detail: string; chosen?: boolean }> }
  | { kind: 'pod'; recipient: string; mode: 'signature' | 'photo' }
  | { kind: 'timer'; recordId: string; from: string; to: string }
  | { kind: 'collection'; recordId: string }
  | { kind: 'discrepancy'; title: string; rows: Array<{ label: string; expected: string; found: string; ok: boolean }> }
  | { kind: 'id-check'; recipient: string; role: string; document: string }

export interface Step {
  id: string
  title: string
  /** Rôle qui agit : donneur d'ordre, planificateur, chauffeur, magasinier… */
  actor: string
  summary: string
  clock: string
  camera: CameraPreset
  ops: Op[]
  panel?: StepPanel
  /** Durée à ×1 (ms) ; sinon déduite du trajet ou valeur par défaut. */
  duration?: number
  /**
   * Qui manipule et qui scanne, quand ce n'est pas l'acteur du rôle de
   * l'étape (ex. : le chauffeur décharge, le magasinier scanne).
   */
  crew?: { carrier?: string; scanner?: string }
}

export type CameraPreset =
  | 'overview' | 'shipper' | 'road-west' | 'road-east' | 'depotA' | 'depotA-docks'
  | 'racks' | 'prep' | 'counter' | 'customer' | 'depotB' | 'transfer'

export interface Scenario {
  id: string
  code: string
  title: string
  short: string
  description: string
  /** Colis suivi par défaut dans l'inspecteur. */
  focus: string
  initial: () => World
  steps: Step[]
}
