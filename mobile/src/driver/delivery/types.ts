import type { LineView } from '@/depot/tours/types'

export interface ServiceRow {
  [key: string]: unknown
  id: string
  number: string | null
  name: string | null
  /** Code du référentiel `order_service`. */
  status: string | null
  requestedFrom: string | null
  requestedTo: string | null
  instructions: string | null
  contacts: { name: string; phone: string | null }[]
  /** Prestation chronométrée (début et fin à saisir). */
  timed: boolean
  /** Une preuve de livraison est enregistrée au serveur pour ce service à cet arrêt. */
  proofRecorded?: boolean
  execution: { startedAt: string; endedAt: string | null; durationMinutes: number | null } | null
}

/** Les champs d'un arrêt d'une tournée du chauffeur (`StopRows::stop`). */
interface StopFields {
  id: string
  tourId: string
  sequence: number
  status: string
  can: { arrive: boolean; complete: boolean; skip: boolean }
  plannedArrivalAt: string | null
  plannedDepartureAt: string | null
  actualArrivalAt: string | null
  actualDepartureAt: string | null
  address: { name: string | null; line1: string | null; line2: string | null; floor: string | null; postalCode: string | null; city: string | null; country: string | null; latitude: number | null; longitude: number | null; instructions: string | null }
}

/** L'arrêt tel qu'il est en cache. */
export interface StopRow extends StopFields {
  [key: string]: unknown
  services: ServiceRow[]
}

/** Un geste de l'appareil pas encore accusé par le serveur. */
export type Waiting = 'arrive' | 'complete' | 'skip' | null

export interface ServiceView extends ServiceRow {
  /** Issue posée sur l'appareil, en attente d'envoi. */
  pendingStatus: string | null
  /** Début ou fin saisis sur l'appareil, en attente d'envoi (heures de l'appareil). */
  pendingStart: string | null
  pendingEnd: string | null
  /** Preuve de livraison : en attente d'envoi, ou acceptée. */
  proof: 'pending' | 'accepted' | null
  /** Dernier refus du serveur pour ce service (message). */
  refused: string | null
}

export interface StopView extends StopFields {
  services: ServiceView[]
  lines: LineView[]
  waiting: Waiting
  /** Arrivé et pas encore terminé ni passé (l'attente de l'appareil comprise) : on livre et on prouve. */
  reached: boolean
  /** Gestes offerts maintenant, l'attente de l'appareil comprise. */
  next: { arrive: boolean; complete: boolean; skip: boolean }
  refused: string | null
}

export interface ProofInput {
  recipientName: string
  signerInformed: boolean
  signature?: { path: string; sha256: string }
  noSignatureReason?: string | null
  photos: { path: string; sha256: string }[]
  remark?: string | null
}
