import type { Referentials } from '@/offline/transport'

import type { ActivityView } from '../activities/types'
import type { StopView } from '../delivery/types'
import type { TruckInventory } from '../returns/types'

import type { AnomalyType, BlockingReason, CompletionSettings, CompletionSummary } from './types'

const list = (value: unknown): string[] => (Array.isArray(value) ? value : [])
const sorted = (names: (string | null | undefined)[]) => [...new Set(names.filter((name): name is string => typeof name === 'string'))].sort()
const barcode = (line: { id: string; package: { barcode: string | null } }) => line.package.barcode ?? line.id

/** Les règles lues dans les référentiels en cache ; absentes (référentiel ancien), on ne clôture pas. */
export function completionSettings(referentials: Referentials | null): CompletionSettings {
  const served = referentials?.settings.completion as Partial<CompletionSettings> | undefined
  return {
    known: typeof served?.target === 'string',
    target: served?.target ?? '',
    allowWithAnomalies: served?.allowWithAnomalies === true,
    requireReason: served?.requireReason !== false,
    closedStops: list(served?.closedStops),
    settledServices: list(served?.settledServices),
  }
}

export interface SummaryInput {
  inventory: TruckInventory
  stops: StopView[]
  /** Les activités ouvertes du chauffeur (lignes du serveur recouvertes de l'appareil). */
  activities: ActivityView[]
  referentials: Referentials | null
  /** Le statut d'où part la clôture, un départ en attente compris. */
  from: string
  pendingOperations: number
}

/**
 * Le récapitulatif, calculé comme le fera le serveur (`TourCompletionAnomalies`)
 * sur ce que l'appareil sait, gestes en attente compris : un arrêt passé ou une
 * issue en attente partiront avant la clôture. Le serveur rejuge à l'application.
 */
export function completionSummary({ inventory, stops, activities, referentials, from, pendingOperations }: SummaryInput): CompletionSummary {
  const settings = completionSettings(referentials)
  const delivery = (referentials?.settings.delivery ?? {}) as { delivered?: string; outcomes?: string[]; serviceFinal?: string[] }
  const outcomes = list(delivery.outcomes)
  const final = [...list(delivery.serviceFinal), ...settings.settledServices]

  const openStops = stops.filter((stop) => !settings.closedStops.includes(stop.status) && stop.waiting !== 'complete' && stop.waiting !== 'skip')
  const reconciled = inventory.step === 'closed'
  const refused = inventory.remaining.filter((line) => outcomes.includes(line.shown) && line.shown !== delivery.delivered)
  const onTruck = inventory.remaining.filter((line) => !refused.includes(line))
  const missing = reconciled ? inventory.lines.filter((line) => !inventory.stranded.includes(line) && (inventory.codes.returnable.includes(line.shown) || line.shown === inventory.codes.unloaded)) : []
  const started = inventory.tour.return != null
  const unsubmitted = inventory.step === 'open' && (started || inventory.remaining.length > 0)

  const anomalies = Object.fromEntries(([
    ['on_truck', reconciled ? [] : sorted(onTruck.map(barcode))],
    ['refused', reconciled ? [] : sorted(refused.map(barcode))],
    ['return_not_submitted', unsubmitted ? [inventory.tour.number] : []],
    ['open_services', sorted(stops.flatMap((stop) => stop.services)
      .filter((service) => service.pendingStatus === null && !final.includes(service.status ?? ''))
      .map((service) => service.number ?? service.id))],
    ['open_activities', sorted(activities.filter((activity) => activity.tourId === inventory.tour.id).map((activity) => activity.label))],
    ['missing', sorted(missing.map(barcode))],
  ] as [AnomalyType, string[]][]).filter(([, names]) => names.length > 0))
  const hasAnomalies = Object.keys(anomalies).length > 0

  const transition = referentials?.transitions.some((edge) => edge.source === 'tour' && edge.from === from && edge.to === settings.target) ?? false
  const blocking: BlockingReason[] = !settings.known ? ['not_configured'] : [
    ...(transition ? [] : ['no_transition' as const]),
    ...(openStops.length > 0 ? ['open_stops' as const] : []),
    ...(hasAnomalies && !settings.allowWithAnomalies ? ['anomalies_forbidden' as const] : []),
  ]

  return {
    blocking,
    openStops: openStops.map((stop) => ({ id: stop.id, sequence: stop.sequence, name: stop.address.name })),
    outcomes: outcomes.map((code) => ({ code, count: inventory.lines.filter((line) => line.shown === code).length })),
    anomalies,
    returnStep: inventory.step,
    pendingOperations,
    requiresReason: settings.known && settings.requireReason && hasAnomalies,
  }
}
