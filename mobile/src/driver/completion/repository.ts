import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { ActivityRepository } from '../activities/repository'
import { DeliveryRepository } from '../delivery/repository'
import { ReturnRepository } from '../returns/repository'
import { DEPART } from '../tours/operations'

import { COMPLETE_TOUR, completionState } from './overlay'
import { completionSettings, completionSummary } from './summary'
import type { CompletionView } from './types'

/**
 * La clôture d'une tournée vue de l'appareil : où elle en est, si elle est
 * proposée, et le récapitulatif montré avant de la confirmer. Rien n'est confirmé
 * localement. La tournée peut déjà avoir quitté l'appareil (terminée sans retour,
 * le serveur ne la sert plus) : l'accusé reste lisible dans l'outbox. Une tournée partie et
 * pas terminée se clôture même servie en retour seul : en cours mais trop ancienne (avant la
 * veille), le serveur la sert ainsi et accepte sa clôture.
 */
export class CompletionRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox
  private readonly delivery: DeliveryRepository
  private readonly returns: ReturnRepository
  private readonly activities: ActivityRepository

  constructor(db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
    this.delivery = new DeliveryRepository(db)
    this.returns = new ReturnRepository(db)
    this.activities = new ActivityRepository(db)
  }

  async view(tourId: string): Promise<CompletionView> {
    const operations = await this.outbox.forTarget(undefined, { type: 'tour', id: tourId }, ['pending', 'conflict', 'rejected', 'accepted'])
    const state = completionState(operations)
    const inventory = await this.returns.inventory(tourId)
    if (inventory === null) return { tourId, number: null, state, offered: false, summary: null }

    const referentials = await this.cache.referential()
    const departure = (referentials?.settings.departure as { target?: string } | undefined)?.target
    const departing = operations.some((operation) => operation.type === DEPART && (operation.status === 'pending' || operation.status === 'accepted'))
    const target = completionSettings(referentials).target
    const { tour, departed, codes } = inventory
    const finished = tour.status === target || codes.terminalTourStatuses.includes(tour.status)

    return {
      tourId, number: tour.number, state,
      offered: departed && !finished && state.kind !== 'pending' && state.kind !== 'accepted',
      summary: completionSummary({
        inventory, referentials, stops: await this.delivery.stops(tourId), activities: (await this.activities.state()).open,
        from: departing && departure ? departure : tour.status,
        pendingOperations: operations.filter((operation) => operation.status === 'pending' && operation.type !== COMPLETE_TOUR).length,
      }),
    }
  }
}
