import type { ReturnCodes, UnloadInput } from '../returns/types'

/**
 * Un colis du dernier chargement de ce chauffeur, resté dans son camion alors que
 * sa tournée lui a échappé (`truckRestitutions`). Rien d'autre : ni arrêt, ni adresse, ni
 * client, ni commande, ni autre colis de la tournée, qui lui reste fermée.
 */
export interface RestitutionRow {
  id: string
  servicePackageId: string
  packageId: string | null
  barcode: string | null
  tourId: string
  tourNumber: string | null
  loadedAt: string | null
  status: string
  [key: string]: unknown
}

/** Le geste de l'appareil sur ce colis : en attente d'envoi, accusé par le serveur, ou refusé. Rien n'est confirmé avant l'accusé. */
export type RestitutionState =
  | { kind: 'pending'; operationId: string; condition: string; reason: string | null }
  | { kind: 'sent'; operationId: string }
  | { kind: 'refused'; operationId: string; message: string | null }

export interface RestitutionLine extends RestitutionRow {
  state: RestitutionState | null
}

export interface RestitutionView {
  codes: ReturnCodes
  lines: RestitutionLine[]
}

export type RestitutionInput = UnloadInput

/** Ce qu'un scan trouve ; seul `ok` mène à une restitution. */
export type RestitutionScan =
  | { kind: 'ok'; line: RestitutionLine }
  | { kind: 'unknown' }
  | { kind: 'ambiguous' }
  | { kind: 'already'; line: RestitutionLine }
