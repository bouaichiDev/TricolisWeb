import type { TourLineRow, TourRow } from '@/depot/tours/types'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { stopRank } from '@/depot/tours/overlay'

import { withClosure } from '../completion/overlay'
import { DEPART } from '../tours/operations'

import { findLine, groupLines, hasDeparted, returnCodes } from './inventory'
import { returnStep, truckLines } from './overlay'
import type { ScanResult, TourReturn, TruckInventory } from './types'

const SCOPE = 'driver'

/**
 * L'inventaire du camion d'une tournée, lu sur l'appareil : les colis du
 * cache recouverts des gestes pas encore accusés, rangés par groupe, et où en
 * est le retour au dépôt. Rien n'est confirmé localement.
 */
export class ReturnRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async inventory(tourId: string): Promise<TruckInventory | null> {
    const cached = await this.cache.get<TourRow & { return?: TourReturn | null }>('tour', tourId, SCOPE)
    if (cached === null) return null

    const rows = (await this.cache.list<TourLineRow>('tour_package', SCOPE, tourId))
      .sort((a, b) => stopRank(a) - stopRank(b) || (a.package.barcode ?? '').localeCompare(b.package.barcode ?? ''))
    const operations = await this.outbox.forTarget(undefined, { type: 'tour', id: tourId }, ['pending', 'conflict', 'rejected', 'accepted'])
    const tour = withClosure(cached, operations)
    const codes = returnCodes(await this.cache.referential())
    const lines = truckLines(rows, operations, codes)

    // Un départ écrit sur l'appareil part avant la fin du déchargement : il compte, refusé le serveur le dira.
    const departing = operations.some((operation) => operation.type === DEPART && (operation.status === 'pending' || operation.status === 'accepted'))

    return { tour, codes, lines, ...groupLines(lines, codes, tour.returnOnly === true), ...returnStep(tour, operations), departed: departing || hasDeparted(tour, codes) }
  }

  /** Le colis scanné dans ce camion (inconnu, en double, déjà déchargé, pas dans le camion : signalé, rien écrit). */
  find(inventory: TruckInventory, code: string): ScanResult {
    return findLine(inventory, code)
  }
}
