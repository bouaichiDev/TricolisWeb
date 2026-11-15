import { matchesCode } from '@/offline/codes'
import type { TourLineRow } from '@/depot/tours/types'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { returnView } from './overlay'
import { depotReturnCodes, findLine } from './reconcile'
import type { DepotReturnCodes, ReturnScan, ReturnView, TourReturnRow } from './types'

export const RETURN_TYPE = 'tour_return'
const PREFIX = 'depot:'
const scope = (depotId: string) => `${PREFIX}${depotId}`
const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

/**
 * Les retours de tournée d'un dépôt lus sur l'appareil (`tourReturns`, servis
 * entiers), recouverts des confirmations et clôtures de l'appareil. Tout est
 * lu sur l'appareil : l'écran marche hors ligne.
 */
export class DepotReturnRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  /** Les retours servis au dépôt, par date puis numéro ; un retour clôturé n'en sort que lorsque le serveur ne le sert plus. */
  async list(depotId: string): Promise<ReturnView[]> {
    const codes = await this.codes()
    const rows = (await this.cache.inScope<TourReturnRow>(RETURN_TYPE, scope(depotId)))
      .sort((a, b) => (a.tourDate ?? '').localeCompare(b.tourDate ?? '') || a.tourNumber.localeCompare(b.tourNumber))
    return Promise.all(rows.map((row) => this.view(row, depotId, codes)))
  }

  /** Un retour, quel que soit le dépôt servi qui le porte. */
  async detail(tourId: string): Promise<ReturnView | null> {
    const found = await this.db.first<{ scope: string; data: string }>(
      'SELECT scope, data FROM entities WHERE type = ? AND id = ? AND scope LIKE ? ORDER BY scope LIMIT 1', [RETURN_TYPE, tourId, `${PREFIX}%`])
    if (found === null) return null
    return this.view(JSON.parse(found.data) as TourReturnRow, found.scope.slice(PREFIX.length), await this.codes())
  }

  /** Le colis scanné dans ce retour (inconnu, en double, déjà confirmé, pas attendu : signalé, rien écrit). */
  find(view: ReturnView, code: string): ReturnScan {
    return findLine(view, code)
  }

  /** Les autres retours du dépôt où ce code figure (« colis d'une autre tournée »). */
  async elsewhere(depotId: string, code: string, tourId: string): Promise<string[]> {
    const rows = await this.cache.inScope<TourReturnRow>(RETURN_TYPE, scope(depotId))
    return rows.filter((row) => row.id !== tourId && (row.lines ?? []).some((line) => matchesCode(line, code))).map((row) => row.tourNumber)
  }

  /**
   * Ce code est chargé sur cette tournée, d'après ses lignes de préparation : le retour ne le sert pas tant que son
   * camion n'est pas attendu (`TourDeparture::truckNotExpected`). Pour dire la vérité à l'agent, rien de plus.
   */
  async loadedOn(view: ReturnView, code: string): Promise<boolean> {
    const lines = await this.cache.list<TourLineRow>('tour_package', scope(view.depotId), view.id)
    return view.codes.loaded !== '' && lines.some((line) => matchesCode(line.package, code) && line.preparation === view.codes.loaded)
  }

  async codes(): Promise<DepotReturnCodes> {
    return depotReturnCodes(await this.cache.referential())
  }

  private async view(row: TourReturnRow, depotId: string, codes: DepotReturnCodes): Promise<ReturnView> {
    const operations = await this.outbox.forTarget(undefined, { type: 'tour', id: row.id }, ['pending', 'conflict', 'rejected', 'accepted'])
    return returnView(row, depotId, operations, codes)
  }
}
