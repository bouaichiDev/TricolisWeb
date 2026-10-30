import { EntityCache } from './cache'
import type { Db } from './db'
import type { SyncTransport } from './transport'
import { TransportError } from './transport'

/**
 * La réception d'un passage de synchronisation : téléchargement initial par
 * pages ou changements depuis le curseur, chaque page dans sa transaction.
 *
 * Un périmètre refusé (403) ou plus servi est effacé du cache ; un curseur
 * refusé relance le téléchargement initial ; les réceptions clôturées sortent
 * de l'appareil au-delà de la fenêtre servie par les référentiels.
 */
export class Puller {
  private readonly cache: EntityCache

  constructor(private readonly db: Db, private readonly transport: SyncTransport, private readonly now: () => Date) {
    this.cache = new EntityCache(db)
  }

  /** Rend le nombre d'entités reçues. */
  async pull(scope: string): Promise<number> {
    const state = await this.db.first<{ cursor: string | null }>('SELECT cursor FROM sync_state WHERE scope = ?', [scope])

    try {
      if (!state?.cursor) return await this.bootstrap(scope)

      const changes = await this.transport.changes(scope, state.cursor)
      return await this.db.transaction(async (tx) => {
        if (changes.referentials) await this.cache.saveReferential(tx, changes.referentials)
        const pulled = await this.cache.applyRows(tx, changes.upserts, scope)
        for (const tombstone of changes.tombstones) await this.cache.remove(tx, tombstone.type, tombstone.id, scope)
        await this.saveCursor(tx, scope, changes.cursor)
        return pulled
      })
    } catch (error) {
      if (!(error instanceof TransportError)) throw error
      if (error.kind === 'scope') {
        await this.db.transaction((tx) => this.cache.dropScope(tx, scope))
        return 0
      }
      if (error.kind === 'invalid' && state?.cursor) {
        // Curseur refusé (illisible, trop ancien) : on repart d'un téléchargement initial.
        await this.db.run('DELETE FROM sync_state WHERE scope = ?', [scope])
        return this.bootstrap(scope)
      }
      throw error
    }
  }

  /** Un dépôt retiré au compte n'est plus demandé : ce qu'il en reste disparaît. */
  async dropStaleScopes(current: string[]): Promise<void> {
    const stale = (await this.cache.scopes()).filter((scope) => !current.includes(scope))
    for (const scope of stale) await this.db.transaction((tx) => this.cache.dropScope(tx, scope))
  }

  /** Les réceptions clôturées depuis plus que la fenêtre servie quittent l'appareil. */
  async evictOutsideWindow(): Promise<void> {
    const days = Number((await this.cache.referential())?.settings.receptionWindowDays)
    if (!Number.isFinite(days) || days <= 0) return
    const cutoff = new Date(this.now().getTime() - days * 86_400_000).toISOString()
    await this.db.transaction((tx) => this.cache.evictClosedBefore(tx, cutoff))
  }

  private async bootstrap(scope: string): Promise<number> {
    let after: string | null = null
    let firstCursor: string | null = null
    let pulled = 0

    do {
      const page = await this.transport.bootstrap(scope, after)
      firstCursor ??= page.cursor
      pulled += await this.db.transaction(async (tx) => {
        if (page.referentials !== null) await this.cache.saveReferential(tx, page.referentials)
        const count = await this.cache.applyRows(tx, page.entities, scope)
        if (page.complete) await this.saveCursor(tx, scope, firstCursor as string, true)
        return count
      })
      after = page.complete ? null : page.next
    } while (after !== null)

    return pulled
  }

  private async saveCursor(tx: Db, scope: string, cursor: string, bootstrapped = false): Promise<void> {
    const at = this.now().toISOString()
    await tx.run(
      `INSERT INTO sync_state (scope, cursor, bootstrapped_at, last_sync_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (scope) DO UPDATE SET cursor = excluded.cursor, last_sync_at = excluded.last_sync_at,
         bootstrapped_at = COALESCE(excluded.bootstrapped_at, sync_state.bootstrapped_at)`,
      [scope, cursor, bootstrapped ? at : null, at],
    )
  }
}
