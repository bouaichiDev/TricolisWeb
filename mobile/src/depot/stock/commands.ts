import type { EntryMode } from '@/depot/entryMode'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { STORE } from './repository'
import type { PackageView, StockLocationRow } from './types'

/**
 * Ranger un colis, écrit sur l'appareil : rien n'est appliqué au cache, le
 * serveur décidera. L'emplacement envoyé comme « vu » est celui que l'agent
 * voit à l'écran :
 * - un rangement en attente → on en dépend, l'emplacement qu'il visait ;
 * - un conflit → l'emplacement serveur montré, et le conflit est tranché ;
 * - sinon l'emplacement du colis.
 */
export class StockCommands {
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
  }

  /** `entryMode` : comment le colis a été saisi (douchette, caméra, clavier), reporté à l'audit. */
  async store(depotId: string, pkg: PackageView, location: StockLocationRow, entryMode?: EntryMode): Promise<string> {
    const target = { type: 'package', id: pkg.id }

    return this.db.transaction(async (tx) => {
      const mine = (await this.outbox.forTarget(tx, target, ['pending', 'conflict'])).filter((operation) => operation.type === STORE)
      const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
      const conflict = mine.filter((operation) => operation.status === 'conflict').at(-1)
      const shown = (conflict?.result?.current as { locationId?: string | null } | undefined)?.locationId

      if (conflict && !pending) await this.outbox.resolve(tx, conflict.operationId)

      return this.outbox.enqueue(tx, {
        type: STORE, target, dependsOn: pending ? [pending.operationId] : [],
        payload: {
          depotId, packageId: pkg.id, locationId: location.id, locationCode: location.code,
          expectedLocationId: pending ? (pending.payload.locationId as string) : conflict ? (shown ?? null) : pkg.locationId,
          ...(entryMode ? { entryMode } : {}),
        },
      })
    })
  }

  /** Garder l'emplacement du serveur : le conflit est tranché, rien n'est renvoyé. */
  async keepServerValue(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }
}
