import type { TourCardFacts } from '@/driver/tours/tourCard'

import type { PreparationEnd } from './preparationEnd'

/** Une tournée du dépôt à préparer (`TourRows::tour`). */
export interface TourRow {
  [key: string]: unknown
  id: string
  number: string
  date: string | null
  depotId: string
  plannedStartAt: string | null
  plannedEndAt: string | null
  /** Heure du départ : renseignée, la tournée est partie (le chargement est clos). */
  actualStartAt?: string | null
  /** Côté chauffeur : on décharge et on déclare seulement, on n'y livre plus (absent : non). */
  returnOnly?: boolean
  /** Côté chauffeur : la distance, les durées, les totaux et le départ. Absent d'une ligne reçue avant leur ajout. */
  card?: TourCardFacts | null
  status: string
  driver: { name: string } | null
  vehicle: { registration: string } | null
  /** Fin de préparation et quai (écart 9) ; absente tant qu'elle n'est pas faite. */
  preparation?: unknown
}

/** Un colis d'un service actif de la tournée (`TourRows::line`). */
export interface TourLineRow {
  [key: string]: unknown
  id: string
  tourId: string
  /** Tout est nul pour une ligne replanifiée (`replanned`) : son service n'est plus sur cette tournée. */
  stop: { id: string | null; sequence: number | null; name: string | null; city: string | null }
  service: { id: string; number: string | null; name: string | null }
  order: { number: string | null; customer: { code: string | null; name: string | null } }
  package: { id: string; barcode: string | null; reference: string | null; weight: number | null; length: number | null; width: number | null; height: number | null; aliases?: string[] }
  locationId: string | null
  locationCode: string | null
  /** Code du référentiel `order_service_package`. */
  preparation: string
  /** Autres tournées du dépôt à préparer qui portent le même colis. */
  alsoOn: string[]
  updatedAt: string | null
  /** Côté chauffeur : chargée sur cette tournée, son service a été replanifié ailleurs ; le colis reste dans ce camion. */
  replanned?: boolean
  /** Côté chauffeur : l'état constaté au déchargement, tant que le colis est revenu ; rechargé, il repart sans. */
  unloadCondition?: string | null
  unloadReason?: string | null
}

/** Ce que l'appareil sait de plus que le serveur : une préparation en attente, ou en conflit. */
export type LineState =
  | { kind: 'pending'; operationId: string; status: string; comment: string | null }
  | { kind: 'conflict'; operationId: string; proposed: string; server: Partial<TourLineRow>; message: string | null }
  /** La dernière préparation de l'agent, refusée par le serveur (ligne retirée, tournée close…) : l'état serveur reste. */
  | { kind: 'rejected'; operationId: string; proposed: string; message: string | null }

export interface LineView extends TourLineRow {
  local: LineState | null
  /** L'état affiché : la préparation en attente, sinon celle du serveur. */
  shown: string
}

export interface TourProgress {
  total: number
  ready: number
  /** Colis signalés (ni à préparer, ni prêts : manquant, endommagé…). */
  anomalies: number
  waiting: number
  conflicts: number
}

export interface TourView extends TourRow {
  lines: LineView[]
  progress: TourProgress
  /** La fin de préparation servie, ou `null`. */
  ended: PreparationEnd | null
  /** Une fin de préparation encore sur l'appareil, avec son quai. */
  finishing: { dockId: string | null } | null
}

/** Les codes posés sans choix, servis par l'API (`settings.preparation`). */
export interface PreparationCodes {
  pending: string
  ready: string
  /** Chargé (au-delà de prêt) : compté prêt, jamais en anomalie. */
  loaded?: string
}
