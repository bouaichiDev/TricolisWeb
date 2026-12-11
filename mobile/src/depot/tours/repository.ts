import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { aliasesOf, matchesCode, pendingAliases } from '@/offline/codes'
import { Outbox } from '@/offline/outbox'

import { overlayLines, progressOf, stopRank } from './overlay'
import { type DepotDock, pendingFinish, preparationEnd } from './preparationEnd'
import type { LineView, PreparationCodes, TourLineRow, TourRow, TourView } from './types'

const scope = (depotId: string) => `depot:${depotId}`
/** `T-JOUR`, `t jour`, `VD 123 456` : on compare sans casse, espaces ni tirets. */
const normalize = (value: string | null | undefined) => (value ?? '').toLowerCase().replace(/[\s\-_/]/g, '')

/**
 * Les tournées d'un dépôt lues sur l'appareil, leurs lignes recouvertes des
 * préparations de l'appareil. Tout est lu sur l'appareil : l'écran marche
 * hors ligne.
 */
export class TourRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  /** Les tournées du dépôt, par date puis numéro, avec leur progression ; `search` : numéro, chauffeur ou véhicule. */
  async list(depotId: string, search = ''): Promise<TourView[]> {
    const needle = normalize(search)
    const tours = (await this.cache.inScope<TourRow>('tour', scope(depotId)))
      .filter((tour) => needle === '' || [tour.number, tour.driver?.name, tour.vehicle?.registration].some((field) => normalize(field).includes(needle)))
      .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? '') || a.number.localeCompare(b.number))
    return Promise.all(tours.map((tour) => this.view(tour)))
  }

  /** `depotId` : la copie de ce dépôt, jamais celle, peut-être périmée, d'un autre. */
  async detail(id: string, depotId?: string): Promise<TourView | null> {
    const tour = await this.cache.get<TourRow>('tour', id, depotId === undefined ? 'depot:%' : scope(depotId))
    return tour === null ? null : this.view(tour)
  }

  /** Les lignes de la tournée qui portent ce code (plusieurs : code en double, l'écran ne choisit pas). */
  async findLines(tour: TourView, code: string): Promise<LineView[]> {
    return code.trim() === '' ? [] : tour.lines.filter((line) => matchesCode(line.package, code))
  }

  /** Les autres tournées du dépôt où ce code figure (« colis d'une autre tournée »). */
  async elsewhere(depotId: string, code: string, tourId: string): Promise<string[]> {
    const tours = new Map((await this.cache.inScope<TourRow>('tour', scope(depotId))).map((tour) => [tour.id, tour.number]))
    const lines = await this.cache.inScope<TourLineRow>('tour_package', scope(depotId))
    return [...new Set(lines.filter((line) => line.tourId !== tourId && matchesCode(line.package, code)).map((line) => tours.get(line.tourId) ?? line.tourId))]
  }

  /** Les lignes de ce code sur toutes les tournées du dépôt (scanner), avec leur tournée. */
  async linesForCode(depotId: string, code: string): Promise<{ tour: TourView; line: LineView }[]> {
    if (code.trim() === '') return []
    const changes = await pendingAliases(this.db)
    const rows = (await this.cache.inScope<TourLineRow>('tour_package', scope(depotId))).filter((line) => matchesCode({ ...line.package, aliases: aliasesOf(line.package.aliases, changes.get(line.package.id)) }, code))
    const tours = await Promise.all([...new Set(rows.map((row) => row.tourId))].map((id) => this.detail(id, depotId)))

    return tours.flatMap((tour) => (tour === null ? [] : tour.lines.filter((line) => matchesCode(line.package, code)).map((line) => ({ tour, line }))))
  }

  /** Les codes posés sans choix ; à défaut de référentiel, aucune ligne n'est comptée prête ni signalée. */
  async codes(): Promise<PreparationCodes> {
    const settings = (await this.cache.referential())?.settings
    const served = settings?.preparation as Partial<PreparationCodes> | undefined
    const loaded = (settings?.loading as { loaded?: string } | undefined)?.loaded
    return { pending: served?.pending ?? '', ready: served?.ready ?? '', loaded }
  }

  private async view(tour: TourRow): Promise<TourView> {
    const changes = await pendingAliases(this.db)
    const rows = (await this.cache.list<TourLineRow>('tour_package', scope(tour.depotId), tour.id))
      .map((line) => ({ ...line, package: { ...line.package, aliases: aliasesOf(line.package.aliases, changes.get(line.package.id)) } }))
      .sort((a, b) => stopRank(a) - stopRank(b) || (a.service.number ?? '').localeCompare(b.service.number ?? '') || (a.package.barcode ?? '').localeCompare(b.package.barcode ?? ''))
    const operations = await this.outbox.forTarget(undefined, { type: 'tour', id: tour.id }, ['pending', 'conflict', 'rejected', 'accepted'])
    const lines = overlayLines(rows, operations)
    return { ...tour, lines, progress: progressOf(lines, await this.codes()), ended: preparationEnd(tour.preparation), finishing: pendingFinish(operations) }
  }

  /** Les quais actifs du dépôt, par code. */
  async docks(depotId: string): Promise<DepotDock[]> {
    return (await this.cache.inScope<DepotDock & Record<string, unknown>>('depot_dock', scope(depotId))).sort((a, b) => a.code.localeCompare(b.code))
  }
}
