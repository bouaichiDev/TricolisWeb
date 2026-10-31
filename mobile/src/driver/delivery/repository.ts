import { overlayLines } from '@/depot/tours/overlay'
import type { TourLineRow } from '@/depot/tours/types'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { DELIVER, serviceStates, stopState } from './overlay'
import type { StopRow, StopView } from './types'

const SCOPE = 'driver'

/**
 * Les arrêts d'une tournée du chauffeur lus sur l'appareil, dans l'ordre :
 * état de l'arrêt, colis à livrer (recouverts des livraisons saisies),
 * services (début, fin, issue, preuve saisis). Rien n'est confirmé
 * localement : tout ce qui attend l'envoi est marqué comme tel.
 */
export class DeliveryRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async stops(tourId: string): Promise<StopView[]> {
    const stops = (await this.cache.list<StopRow>('tour_stop', SCOPE, tourId)).sort((a, b) => a.sequence - b.sequence)
    const lines = await this.cache.list<TourLineRow>('tour_package', SCOPE, tourId)
    const operations = await this.outbox.forTarget(undefined, { type: 'tour', id: tourId }, ['pending', 'conflict', 'rejected', 'accepted'])
    const delivered = overlayLines(lines, operations, DELIVER)

    return stops.map((stop) => {
      const state = stopState(stop, operations)
      return {
        ...stop, waiting: state.waiting, next: state.next, refused: state.refused,
        services: serviceStates(stop.services, operations),
        lines: delivered.filter((line) => line.stop.id === stop.id),
      }
    })
  }

  async stop(tourId: string, stopId: string): Promise<StopView | null> {
    return (await this.stops(tourId)).find((stop) => stop.id === stopId) ?? null
  }
}
