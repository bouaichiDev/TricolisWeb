import type { ReturnStep } from '../returns/types'

/** Les règles servies (`settings.completion`) : rien de codé en dur sur l'appareil. */
export interface CompletionSettings {
  /** Les règles sont téléchargées : sans elles, on ne clôture pas à l'aveugle. */
  known: boolean
  target: string
  allowWithAnomalies: boolean
  requireReason: boolean
  /** Statuts d'un arrêt qui ne retient plus la fin de la tournée. */
  closedStops: string[]
  /** Statuts d'un service qui ne regardent plus le chauffeur. */
  settledServices: string[]
}

/** Les mêmes types que le serveur (`TourCompletionAnomalies`) ; le motif les couvre tous. */
export type AnomalyType = 'on_truck' | 'refused' | 'return_not_submitted' | 'open_services' | 'open_activities' | 'missing'

export type BlockingReason = 'not_configured' | 'no_transition' | 'open_stops' | 'anomalies_forbidden'

export interface CompletionSummary {
  /** Ce qui empêche de confirmer ; vide, la clôture peut être écrite. */
  blocking: BlockingReason[]
  openStops: { id: string; sequence: number; name: string | null }[]
  /** Colis par issue servie (`settings.delivery.outcomes`). */
  outcomes: { code: string; count: number }[]
  /** Par type, seulement ceux qui ont une anomalie : codes-barres, numéros de service, activités. */
  anomalies: Partial<Record<AnomalyType, string[]>>
  returnStep: ReturnStep
  /** Opérations de la tournée qui attendent l'envoi : elles partiront avant la clôture. */
  pendingOperations: number
  requiresReason: boolean
}

/**
 * La clôture vue de l'appareil. Seul `accepted` dit la tournée clôturée : c'est
 * l'accusé du serveur. `pending` est écrit ici, pas encore confirmé ; `refused`
 * porte le message du serveur.
 */
export type CompletionState =
  | { kind: 'none' }
  | { kind: 'pending'; operationId: string }
  | { kind: 'accepted' }
  | { kind: 'refused'; message: string }

export interface CompletionView {
  tourId: string
  /** Nul quand la tournée n'est plus sur l'appareil. */
  number: string | null
  state: CompletionState
  /** « Terminer la tournée » est proposé : partie, pas terminée, pas en retour seul, pas déjà écrite. */
  offered: boolean
  summary: CompletionSummary | null
}
