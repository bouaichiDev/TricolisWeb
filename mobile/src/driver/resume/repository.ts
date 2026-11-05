import type { TourRow } from '@/depot/tours/types'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'

import { DeliveryRepository } from '../delivery/repository'

import type { DraftOwner, Drafts } from './drafts'
import { resumePlan, type ResumePlan } from './resumable'

const SCOPE = 'driver'

/** Ce qu'il y a à reprendre : tout est lu sur l'appareil, avant toute dépendance au réseau. Seul le périmètre du chauffeur est lu. */
export class ResumeRepository {
  private readonly cache: EntityCache
  private readonly delivery: DeliveryRepository

  constructor(db: Db, private readonly drafts: Drafts) {
    this.cache = new EntityCache(db)
    this.delivery = new DeliveryRepository(db)
  }

  async plan(owner: DraftOwner): Promise<ResumePlan> {
    const tours = await this.cache.inScope<TourRow>('tour', SCOPE)
    const stops = await Promise.all(tours.map(async (tour) => ({ tourId: tour.id, tourNumber: tour.number, stops: await this.delivery.stops(tour.id) })))
    const plan = resumePlan(stops, await this.drafts.list(owner), await this.cache.referential())
    // Le geste a été enregistré, l'arrêt brutal est venu juste avant l'effacement du brouillon.
    await Promise.all(plan.settled.map((draft) => this.drafts.remove(owner, draft.kind, draft.serviceId)))

    return plan
  }
}
