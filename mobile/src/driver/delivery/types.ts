import type { StopEstimate } from '@/driver/tours/route'
import type { CollectionView } from './collection'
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
  /** Les articles de la prestation : lignes de commande allouées à ses colis. */
  articles?: Article[]
  execution: { startedAt: string; endedAt: string | null; durationMinutes: number | null; durationSource?: 'device' | 'server' | null; items?: ItemResult[] } | null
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
  /** L'estimation du serveur (heure d'arrivée, tronçon), absente tant que l'itinéraire n'est pas calculé. */
  estimate?: StopEstimate | null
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
  /** Accepté par le serveur, pas encore relu : la synchronisation a pu s'arrêter entre les deux. */
  answeredStart?: string | null
  answeredEnd?: string | null
  /** Preuve de livraison : en attente d'envoi, ou acceptée. */
  proof: 'pending' | 'accepted' | null
  /** Dernier refus du serveur pour ce service (message). */
  refused: string | null
  /** Réclamations saisies sur l'appareil, en attente d'envoi. */
  pendingClaims: number
  /** La dernière réclamation a été refusée par le serveur (message). */
  claimRefused: string | null
  /** L'encaissement attendu sur ce service, recouvert de ce que l'appareil a déclaré. */
  collection?: CollectionView | null
}

export interface Article {
  orderLineId: string
  name: string | null
  articleCode: string | null
  quantity: number
}

/** Le compte rendu d'un article : quantités réalisées, non réalisées, manquantes, abîmées, et le motif. */
export interface ItemResult {
  orderLineId: string
  done: number
  notDone: number
  missing: number
  damaged: number
  reason: string | null
}

export interface ClaimInput {
  claimType: string
  description: string
  orderLineId?: string | null
  servicePackageId?: string | null
  photos: { path: string; sha256: string }[]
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
  /** La clôture de la tournée attend l'envoi : plus aucun geste ne se saisit ici. */
  closing: boolean
}

export interface ProofInput {
  recipientName: string
  signerInformed: boolean
  signature?: { path: string; sha256: string }
  noSignatureReason?: string | null
  photos: { path: string; sha256: string }[]
  remark?: string | null
}
