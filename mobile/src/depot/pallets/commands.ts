import type { Db } from '@/offline/db'
import { newUlid } from '@/offline/ids'
import { Outbox } from '@/offline/outbox'

import type { EntryMode } from '../entryMode'
import type { StockLocationRow } from '../stock/types'

import { PALLET_ADD, PALLET_CREATE, PALLET_REMOVE, PALLET_STORE, type PalletView } from './types'

/**
 * Les gestes sur une palette, écrits sur l'appareil puis envoyés dans l'ordre : chacun dépend du précédent de la même
 * palette (une palette créée hors ligne existe au serveur avant qu'on y mette un colis). Rien n'est appliqué au cache.
 */
export class PalletCommands {
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
  }

  /** Une palette vide, créée hors ligne : l'identifiant est tiré ici, la référence en dérive. */
  async create(depotId: string): Promise<string> {
    const palletId = newUlid()
    await this.outbox.enqueue(undefined, { type: PALLET_CREATE, target: { type: 'pallet', id: palletId }, payload: { depotId, palletId } })
    return palletId
  }

  add(pallet: PalletView, packageId: string, entryMode?: EntryMode): Promise<string> {
    return this.chain(pallet, PALLET_ADD, { packageId, ...(entryMode ? { entryMode } : {}) })
  }

  remove(pallet: PalletView, packageId: string): Promise<string> {
    return this.chain(pallet, PALLET_REMOVE, { packageId })
  }

  /** Placer ou déplacer : l'emplacement vu est celui affiché (en attente compris). */
  store(pallet: PalletView, location: StockLocationRow, entryMode?: EntryMode): Promise<string> {
    return this.chain(pallet, PALLET_STORE, { locationId: location.id, expectedLocationId: pallet.locationId, ...(entryMode ? { entryMode } : {}) })
  }

  dismantle(pallet: PalletView): Promise<string> {
    return this.chain(pallet, PALLET_STORE, { dismantle: true })
  }

  /** Trancher un refus ou un conflit : le geste est écarté, l'état du serveur reste. */
  async dismiss(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }

  private chain(pallet: PalletView, type: string, payload: Record<string, unknown>): Promise<string> {
    const target = { type: 'pallet', id: pallet.id }
    return this.db.transaction(async (tx) => {
      const previous = (await this.outbox.forTarget(tx, target, ['pending'])).at(-1)
      return this.outbox.enqueue(tx, { type, target, dependsOn: previous ? [previous.operationId] : [], payload: { depotId: pallet.depotId, palletId: pallet.id, ...payload } })
    })
  }
}
