import { overlayLines, stopRank } from '@/depot/tours/overlay'
import type { LineView, TourLineRow, TourRow } from '@/depot/tours/types'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { matchesCode } from '@/offline/codes'
import { Outbox } from '@/offline/outbox'

import { completionState, withClosure } from '../completion/overlay'
import { CompletionRepository } from '../completion/repository'
import type { CompletionView } from '../completion/types'

import { isStranded } from './custody'
import { DEPART, LOAD } from './operations'

export { DEPART, LOAD } from './operations'

const SCOPE = 'driver'
const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

/** Les codes servis par l'API (`settings.loading`) : prêt à charger, chargé. */
export interface LoadingCodes {
  ready: string
  loaded: string
}

/** Le manifeste : chargés (en attente compris), à charger (prêts), pas prêts (à préparer, signalés). Un colis resté chez le chauffeur précédent n'y compte pas : `stranded`, à part. */
export interface Manifest {
  total: number
  loaded: number
  toLoad: number
  notReady: number
  waiting: number
  conflicts: number
  stranded: number
}

export interface DriverTourView extends TourRow {
  lines: LineView[]
  manifest: Manifest
  /** Un départ attend l'envoi : on ne charge plus. */
  departing: boolean
  /** Le dernier départ a été refusé par le serveur (message) : le chargement est rouvert. */
  departRefused: string | null
  /** Une clôture attend l'envoi : la tournée n'est pas confirmée terminée. */
  closing: boolean
}

/**
 * Les tournées du chauffeur lues sur l'appareil, leurs lignes recouvertes des
 * chargements de l'appareil (en attente, en conflit, acceptés). Rien n'est
 * confirmé localement : un colis chargé hors ligne est « en attente ».
 */
export class DriverRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox
  private readonly completions: CompletionRepository

  constructor(db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
    this.completions = new CompletionRepository(db)
  }

  /** La clôture de la tournée : son état, et le récapitulatif avant de la confirmer. */
  completion(id: string): Promise<CompletionView> {
    return this.completions.view(id)
  }

  async list(): Promise<DriverTourView[]> {
    const tours = (await this.cache.inScope<TourRow>('tour', SCOPE))
      .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.number.localeCompare(b.number))
    return Promise.all(tours.map((tour) => this.view(tour)))
  }

  async detail(id: string): Promise<DriverTourView | null> {
    const tour = await this.cache.get<TourRow>('tour', id, SCOPE)
    return tour === null ? null : this.view(tour)
  }

  /** Les lignes de la tournée qui portent ce code (plusieurs : code en double, l'écran ne choisit pas). */
  findLines(tour: DriverTourView, code: string): LineView[] {
    return code.trim() === '' ? [] : tour.lines.filter((line) => matchesCode(line.package, code))
  }

  /** Les autres tournées du chauffeur où ce code figure. */
  async elsewhere(code: string, tourId: string): Promise<string[]> {
    const tours = new Map((await this.cache.inScope<TourRow>('tour', SCOPE)).map((tour) => [tour.id, tour.number]))
    const lines = await this.cache.inScope<TourLineRow>('tour_package', SCOPE)
    return [...new Set(lines.filter((line) => line.tourId !== tourId && matchesCode(line.package, code)).map((line) => tours.get(line.tourId) ?? line.tourId))]
  }

  async codes(): Promise<LoadingCodes> {
    const served = (await this.cache.referential())?.settings.loading as Partial<LoadingCodes> | undefined
    return { ready: served?.ready ?? '', loaded: served?.loaded ?? '' }
  }

  private async view(tour: TourRow): Promise<DriverTourView> {
    const rows = (await this.cache.list<TourLineRow>('tour_package', SCOPE, tour.id))
      .sort((a, b) => stopRank(a) - stopRank(b) || (a.package.barcode ?? '').localeCompare(b.package.barcode ?? ''))
    const operations = await this.outbox.forTarget(undefined, { type: 'tour', id: tour.id }, ['pending', 'conflict', 'rejected', 'accepted'])
    const lines = overlayLines(rows, operations, LOAD)
    const codes = await this.codes()
    const counted = lines.filter((line) => !isStranded(line))
    const loaded = counted.filter((line) => line.shown === codes.loaded).length
    const toLoad = counted.filter((line) => line.shown === codes.ready).length
    const settings = (await this.cache.referential())?.settings as { delivery?: { delivered?: string; outcomes?: string[] }; returns?: { unloaded?: string; returned?: string } } | undefined
    const gone = [settings?.delivery?.delivered, ...(settings?.delivery?.outcomes ?? []), settings?.returns?.unloaded, settings?.returns?.returned]
    const notReady = codes.ready === '' ? 0 : counted.filter((line) => line.shown !== codes.loaded && line.shown !== codes.ready && !gone.includes(line.shown)).length

    const departs = operations.filter((operation) => operation.type === DEPART)
    const lastDepart = departs.at(-1)
    // Un départ accepté se voit avant le retour des changements (heure de départ servie).
    const departed = departs.filter((operation) => operation.status === 'accepted').map((operation) => operation.result?.data as Partial<TourRow> | undefined).at(-1)

    return {
      // Le départ accepté ne vaut que tant que le cache l'ignore : il ne ramène pas « en cours » une tournée terminée depuis.
      ...withClosure(departed?.actualStartAt && !tour.actualStartAt ? { ...tour, actualStartAt: departed.actualStartAt, status: departed.status ?? tour.status } : tour, operations), lines,
      manifest: {
        total: counted.length, loaded, toLoad, notReady,
        waiting: counted.filter((line) => line.local?.kind === 'pending').length, conflicts: counted.filter((line) => line.local?.kind === 'conflict').length,
        stranded: lines.length - counted.length,
      },
      departing: lastDepart?.status === 'pending',
      departRefused: lastDepart?.status === 'rejected' || lastDepart?.status === 'conflict' ? (lastDepart.result?.message ?? '') : null,
      closing: completionState(operations).kind === 'pending',
    }
  }
}
