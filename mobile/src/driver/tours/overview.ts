import type { Referentials } from '@/offline/transport'

import { completionSettings } from '../completion/summary'
import type { StopView } from '../delivery/types'
import { hasDeparted, returnCodes } from '../returns/inventory'
import type { TruckInventory } from '../returns/types'

import { isStranded } from './custody'
import type { DriverTourView } from './repository'

export type TourPhase = 'toLoad' | 'onRoad' | 'returnOnly' | 'finished'

/** Où en est une tournée pour le chauffeur : c'est elle qui décide de l'action proposée. Un départ écrit sur l'appareil compte comme parti. */
export function tourPhase(tour: Pick<DriverTourView, 'status' | 'returnOnly' | 'actualStartAt' | 'departing'>, referentials: Referentials | null): TourPhase {
  if (tour.returnOnly === true) return 'returnOnly'
  const codes = returnCodes(referentials)
  if (codes.terminalTourStatuses.includes(tour.status)) return 'finished'
  return tour.departing || hasDeparted(tour, codes) ? 'onRoad' : 'toLoad'
}

/** La tournée à continuer : celle qui roule, sinon celle à charger (du jour d'abord), sinon un retour à finir. */
export function pickActiveTour(tours: readonly DriverTourView[], referentials: Referentials | null, today: string): DriverTourView | null {
  const inPhase = (phase: TourPhase) => tours.filter((tour) => tourPhase(tour, referentials) === phase)
  const toLoad = inPhase('toLoad')
  return inPhase('onRoad')[0] ?? toLoad.find((tour) => (tour.date ?? '') >= today) ?? toLoad[0] ?? inPhase('returnOnly')[0] ?? null
}

export interface StopProgress {
  total: number
  /** Fermés au serveur. */
  done: number
  /** Terminés ou passés sur l'appareil, en attente d'envoi : jamais comptés comme faits. */
  waiting: number
  next: StopView | null
}

/** L'avancement des arrêts, sans rien présumer : sans les statuts servis, aucun n'est dit fermé. */
export function stopProgress(stops: readonly StopView[], referentials: Referentials | null): StopProgress {
  const { closedStops } = completionSettings(referentials)
  const closed = (stop: StopView) => closedStops.includes(stop.status)
  const leaving = (stop: StopView) => stop.waiting === 'complete' || stop.waiting === 'skip'

  return {
    total: stops.length,
    done: stops.filter(closed).length,
    waiting: stops.filter((stop) => !closed(stop) && leaving(stop)).length,
    next: stops.find((stop) => !closed(stop) && !leaving(stop)) ?? null,
  }
}

export interface TourCounters {
  loaded: number
  delivered: number
  notDelivered: number
  toReturn: number
  /** Dont sur l'appareil, en attente d'envoi. */
  pending: number
}

/** Les colis d'une tournée pour le tableau de bord : gestes de l'appareil compris, comptés à part dans `pending`. */
export function tourCounters(inventory: TruckInventory, referentials: Referentials | null): TourCounters {
  const { loaded, delivered } = inventory.codes
  const outcomes = (referentials?.settings.delivery as { outcomes?: string[] } | undefined)?.outcomes ?? []
  const lines = inventory.lines.filter((line) => !isStranded(line))

  return {
    loaded: lines.filter((line) => line.shown === loaded).length,
    delivered: inventory.delivered,
    notDelivered: lines.filter((line) => outcomes.includes(line.shown) && line.shown !== delivered).length,
    toReturn: inventory.groups.toReturn.length,
    pending: lines.filter((line) => line.pending).length,
  }
}

export interface LoadingCounters {
  loaded: number
  missing: number
  anomalies: number
  stranded: number
}

interface LoadingSettings {
  loading?: { ready?: string; loaded?: string }
  preparation?: { pending?: string; ready?: string }
  delivery?: { outcomes?: string[] }
  returns?: { unloaded?: string; returned?: string }
}

/**
 * Le chargement en trois chiffres : dans le camion, à monter, en anomalie (refus du serveur, ou état
 * ni à préparer ni prêt). Ce qui a déjà quitté le camion n'y compte plus ; sans les codes servis, seul un refus dit l'anomalie.
 */
export function loadingCounters(tour: Pick<DriverTourView, 'lines'>, referentials: Referentials | null): LoadingCounters {
  const { loading, preparation, delivery, returns } = (referentials?.settings ?? {}) as LoadingSettings
  const gone = [...(delivery?.outcomes ?? []), returns?.unloaded, returns?.returned]
  const ordinary = [preparation?.pending, preparation?.ready, loading?.ready, loading?.loaded]
  const known = preparation?.pending !== undefined && preparation.ready !== undefined
  const counters: LoadingCounters = { loaded: 0, missing: 0, anomalies: 0, stranded: 0 }

  for (const line of tour.lines) {
    if (isStranded(line)) counters.stranded += 1
    else if (line.local?.kind === 'conflict' || line.local?.kind === 'rejected') counters.anomalies += 1
    else if (gone.includes(line.shown)) continue
    else if (known && !ordinary.includes(line.shown)) counters.anomalies += 1
    else if (line.shown === loading?.loaded) counters.loaded += 1
    else counters.missing += 1
  }
  return counters
}
