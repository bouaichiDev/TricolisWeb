import type { StopView } from '../delivery/types'

import type { AnomalyType, CompletionSummary } from './types'

export interface ClosureStats {
  stopsDone: number
  stopsOpen: number
  servicesDone: number
  servicesOpen: number
  onTruck: number
}

/** Les chiffres de la synthèse, lus du récapitulatif déjà calculé (`completionSummary`) : aucune règle de plus. */
export function closureStats({ openStops, anomalies }: CompletionSummary, stops: readonly StopView[]): ClosureStats {
  const services = stops.reduce((total, stop) => total + stop.services.length, 0)
  const servicesOpen = anomalies.open_services?.length ?? 0

  return {
    stopsDone: Math.max(0, stops.length - openStops.length),
    stopsOpen: openStops.length,
    servicesDone: Math.max(0, services - servicesOpen),
    servicesOpen,
    onTruck: (anomalies.on_truck?.length ?? 0) + (anomalies.refused?.length ?? 0),
  }
}

export type ClosureTarget = 'truck' | 'stops' | 'activity'

const TARGETS: Record<AnomalyType, ClosureTarget | null> = {
  on_truck: 'truck', refused: 'truck', return_not_submitted: 'truck', open_services: 'stops', open_activities: 'activity', missing: null,
}

/** Où régler une anomalie ; `null` : elle ne se résout pas au chauffeur (un colis non retrouvé au retour). */
export const anomalyTarget = (type: AnomalyType): ClosureTarget | null => TARGETS[type]
