import type { LineView } from '@/depot/tours/types'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { DEPART, type DriverTourView, LOAD } from './repository'

/**
 * Ce que le chauffeur fait au chargement, écrit sur l'appareil : rien n'est
 * appliqué au cache, le serveur décidera (un colis pas encore prêt revient en
 * conflit). Le code « chargé » accompagne l'opération pour l'affichage.
 */
export class DriverCommands {
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
  }

  async load(tour: DriverTourView, line: LineView, loaded = 'loaded'): Promise<string> {
    return this.outbox.enqueue(undefined, {
      type: LOAD, target: { type: 'tour', id: tour.id },
      payload: { tourId: tour.id, servicePackageId: line.id, status: loaded },
    })
  }

  /** Partir : après les chargements en attente de la tournée (le serveur compte les colis non chargés). */
  async depart(tour: DriverTourView, partial: boolean, reason: string | null): Promise<string> {
    const target = { type: 'tour', id: tour.id }

    return this.db.transaction(async (tx) => {
      const loads = (await this.outbox.forTarget(tx, target, ['pending'])).filter((operation) => operation.type === LOAD)
      return this.outbox.enqueue(tx, {
        type: DEPART, target, dependsOn: loads.map((operation) => operation.operationId),
        payload: { tourId: tour.id, partial, reason: reason?.trim() || null },
      })
    })
  }

  /** Garder l'état du serveur : le conflit est tranché, rien n'est renvoyé. */
  async keepServerValue(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }
}
