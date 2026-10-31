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

  /** Charger ; un conflit précédent sur cette ligne est tranché par ce nouveau chargement. */
  async load(tour: DriverTourView, line: LineView, loaded = 'loaded'): Promise<string> {
    return this.db.transaction(async (tx) => {
      if (line.local?.kind === 'conflict') await this.outbox.resolve(tx, line.local.operationId)
      return this.outbox.enqueue(tx, {
        type: LOAD, target: { type: 'tour', id: tour.id },
        payload: { tourId: tour.id, servicePackageId: line.id, status: loaded },
      })
    })
  }

  /**
   * Partir : enregistré après les chargements (l'outbox part dans l'ordre),
   * **sans en dépendre** — un chargement refusé ne doit pas faire perdre un
   * départ réel ; le serveur compte lui-même les colis non chargés.
   */
  async depart(tour: DriverTourView, partial: boolean, reason: string | null): Promise<string> {
    return this.outbox.enqueue(undefined, {
      type: DEPART, target: { type: 'tour', id: tour.id },
      payload: { tourId: tour.id, partial, reason: reason?.trim() || null },
    })
  }

  /** Garder l'état du serveur : le conflit est tranché, rien n'est renvoyé. */
  async keepServerValue(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }
}
