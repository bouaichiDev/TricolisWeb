import { overlayLines } from '@/depot/tours/overlay'
import type { TourLineRow, TourRow } from '@/depot/tours/types'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { completionState, withClosure } from '../completion/overlay'
import { LOAD } from '../tours/operations'

import { DELIVER, serviceStates, stopState } from './overlay'
import type { StopRow, StopView } from './types'

const SCOPE = 'driver'

/**
 * Les arrêts d'une tournée du chauffeur lus sur l'appareil, dans l'ordre :
 * état de l'arrêt, colis à livrer (recouverts des livraisons saisies),
 * services (début, fin, issue, preuve saisis). Rien n'est confirmé
 * localement : tout ce qui attend l'envoi est marqué comme tel. Une tournée en
 * retour seul n'a plus d'arrêt à montrer, quel que soit son statut (une clôture
 * acceptée, pas encore redescendue, l'y met déjà).
 */
export class DeliveryRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async stops(tourId: string): Promise<StopView[]> {
    const operations = await this.outbox.forTarget(undefined, { type: 'tour', id: tourId }, ['pending', 'conflict', 'rejected', 'accepted'])
    const tour = await this.cache.get<TourRow>('tour', tourId, SCOPE)
    if (tour !== null && withClosure(tour, operations).returnOnly === true) return []
    const closing = completionState(operations).kind === 'pending'
    const stops = (await this.cache.list<StopRow>('tour_stop', SCOPE, tourId)).sort((a, b) => a.sequence - b.sequence)
    const lines = await this.cache.list<TourLineRow>('tour_package', SCOPE, tourId)
    // Un chargement en attente compte pour la livraison : chargé hors ligne, livré hors ligne.
    const loaded = overlayLines(lines, operations, LOAD).map(({ local, shown, ...line }) => ({ ...line, preparation: local?.kind === 'pending' ? shown : line.preparation }))
    const delivered = overlayLines(loaded, operations, DELIVER)

    return stops.map((stop) => {
      const state = stopState(stop, operations)
      return {
        // Une clôture écrite ferme l'arrêt : un geste saisi après elle serait refusé par le serveur.
        ...stop, waiting: state.waiting, next: closing ? { arrive: false, complete: false, skip: false } : state.next, refused: state.refused,
        reached: !closing && state.reached, closing,
        services: serviceStates(stop.services, operations),
        lines: delivered.filter((line) => line.stop.id === stop.id),
      }
    })
  }

  async stop(tourId: string, stopId: string): Promise<StopView | null> {
    return (await this.stops(tourId)).find((stop) => stop.id === stopId) ?? null
  }
}
