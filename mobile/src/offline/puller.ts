import { BootstrapCheckpoints, CHECKPOINT_MAX_AGE_MS } from './bootstrapCheckpoints'
import { EntityCache } from './cache'
import type { Db } from './db'
import type { BootstrapPage, SyncTransport } from './transport'
import { TransportError } from './transport'

/** Un périmètre est retéléchargé à ce rythme, en ligne : ce que le serveur ne dit pas (fantômes) finit par partir. */
export const REBOOTSTRAP_DAYS = 7
/** Un retéléchargement périodique rend la main après ce temps : les envois et le delta passent, il reprendra au passage suivant. */
export const REFRESH_SLICE_MS = 60_000
export { CHECKPOINT_MAX_AGE_MS }
const DAY = 86_400_000

interface ScopeState {
  cursor: string | null
  etag: string | null
  bootstrapped_at: string | null
}

/**
 * La réception d'un passage de synchronisation : téléchargement initial par
 * pages ou changements depuis le curseur, chaque page dans sa transaction.
 *
 * Tout téléchargement marque ce qu'il sert et, une fois complet seulement, retire
 * du périmètre ce qu'il n'a pas servi (ni la file ni les médias, qui ne sont pas
 * dans le cache) : c'est ainsi qu'un curseur trop vieux (410) ou refusé (422)
 * converge, comme le retéléchargement périodique. Il se reprend au jeton suivant
 * (`BootstrapCheckpoints`), même génération, sans jamais repartir de la page 1 sauf
 * au-delà de 24 h ou si le jeton est refusé. Pendant ce temps le delta continue :
 * ses lignes portent la génération en cours, le balayage ne les prend pas pour des
 * fantômes. Une page qui les écraserait avec un état plus ancien est corrigée au
 * passage suivant : le curseur retenu reste celui de la première page. Un périmètre retiré
 * (`scope_revoked`) ou plus servi est effacé du cache ; les réceptions clôturées
 * sortent de l'appareil au-delà de la fenêtre servie par les référentiels.
 */
export class Puller {
  private readonly cache: EntityCache
  private readonly checkpoints: BootstrapCheckpoints

  constructor(private readonly db: Db, private readonly transport: SyncTransport, private readonly now: () => Date) {
    this.cache = new EntityCache(db)
    this.checkpoints = new BootstrapCheckpoints(db)
  }

  /** Rend le nombre d'entités reçues. */
  async pull(scope: string): Promise<number> {
    try {
      return await this.fresh(scope)
    } catch (error) {
      if (!(error instanceof TransportError) || error.kind !== 'scope') throw error
      await this.db.transaction((tx) => this.cache.dropScope(tx, scope))
      return 0
    }
  }

  private async fresh(scope: string): Promise<number> {
    const state = await this.db.first<ScopeState>('SELECT cursor, etag, bootstrapped_at FROM sync_state WHERE scope = ?', [scope])
    if (!state?.cursor) return this.bootstrap(scope)

    let changes
    try {
      changes = await this.transport.changes(scope, state.cursor, state.etag)
    } catch (error) {
      if (error instanceof TransportError && (error.kind === 'resync' || error.kind === 'invalid')) return this.bootstrap(scope)
      throw error
    }

    const downloading = await this.checkpoints.active(scope, this.now())
    const pulled = await this.db.transaction(async (tx) => {
      if (changes.referentials) await this.cache.saveReferential(tx, changes.referentials)
      // Omis ne veut pas dire vide : instantanés inchangés, l'appareil garde les siens.
      const pulled = await this.cache.applyRows(tx, changes.snapshotsUnchanged ? this.cache.withoutSnapshots(changes.upserts) : changes.upserts, scope, downloading?.generation ?? null)
      for (const tombstone of changes.tombstones ?? []) await this.cache.remove(tx, tombstone.type, tombstone.id, scope)
      await this.saveCursor(tx, scope, changes.cursor, changes.etag ?? (changes.snapshotsUnchanged ? state.etag : null))
      return pulled
    })
    return downloading !== null || this.outdated(state.bootstrapped_at) ? pulled + (await this.refreshed(scope)) : pulled
  }

  /**
   * Le retéléchargement périodique vient après le delta : sur un réseau instable,
   * les nouveautés passent quand même. Interrompu, il ne balaie rien, n'arrête pas
   * le passage ni les autres périmètres, et reprendra au passage suivant, au jeton suivant.
   */
  private async refreshed(scope: string): Promise<number> {
    try {
      return await this.bootstrap(scope, this.now().getTime() + REFRESH_SLICE_MS)
    } catch (error) {
      if (error instanceof TransportError && (error.kind === 'server' || error.kind === 'network')) return 0
      throw error
    }
  }

  /** Un dépôt retiré au compte n'est plus demandé : ce qu'il en reste disparaît. Sans périmètre connu (session pas encore lue), rien à conclure. */
  async dropStaleScopes(current: string[]): Promise<void> {
    if (current.length === 0) return
    const stale = (await this.cache.scopes()).filter((scope) => !current.includes(scope))
    for (const scope of stale) await this.db.transaction((tx) => this.cache.dropScope(tx, scope))
  }

  /** Les réceptions clôturées depuis plus que la fenêtre servie quittent l'appareil. */
  async evictOutsideWindow(): Promise<void> {
    const days = Number((await this.cache.referential())?.settings.receptionWindowDays)
    if (!Number.isFinite(days) || days <= 0) return
    const cutoff = new Date(this.now().getTime() - days * DAY).toISOString()
    await this.db.transaction((tx) => this.cache.evictClosedBefore(tx, cutoff))
  }

  private outdated(bootstrappedAt: string | null): boolean {
    return bootstrappedAt !== null && this.now().getTime() - Date.parse(bootstrappedAt) >= REBOOTSTRAP_DAYS * DAY
  }

  /** `until` : l'heure où rendre la main, le point de reprise fera le reste. */
  private async bootstrap(scope: string, until = Infinity): Promise<number> {
    const resumed = await this.checkpoints.active(scope, this.now())
    const generation = resumed?.generation ?? (await this.cache.nextGeneration(scope))
    const startedAt = resumed?.startedAt ?? this.now().toISOString()
    let after = resumed?.nextToken ?? null
    let firstCursor = resumed?.firstCursor ?? null
    let pulled = 0

    for (;;) {
      let page: BootstrapPage
      try {
        page = await this.transport.bootstrap(scope, after)
      } catch (error) {
        if (after === null || !(error instanceof TransportError) || (error.kind !== 'invalid' && error.kind !== 'resync')) throw error
        // Le jeton n'est plus accepté : nouveau téléchargement, nouvelle génération, le balayage reste juste.
        await this.checkpoints.clear(this.db, scope)
        return pulled + (await this.bootstrap(scope, until))
      }
      const { next, complete } = page
      if (!complete && !next) throw new TransportError('server', 'Page incomplète sans suite.')
      const cursor: string = firstCursor ?? page.cursor
      firstCursor = cursor

      pulled += await this.db.transaction(async (tx) => {
        if (page.referentials) await this.cache.saveReferential(tx, page.referentials)
        const count = await this.cache.applyRows(tx, page.entities, scope, generation)
        if (complete) {
          await this.cache.sweep(tx, scope, generation)
          await this.saveCursor(tx, scope, cursor, page.etag ?? null, true)
          await this.checkpoints.clear(tx, scope)
        } else {
          await this.checkpoints.save(tx, scope, { generation, nextToken: next as string, firstCursor: cursor, startedAt })
        }
        return count
      })
      if (complete || this.now().getTime() >= until) return pulled
      after = next
    }
  }

  private async saveCursor(tx: Db, scope: string, cursor: string, etag: string | null, bootstrapped = false): Promise<void> {
    const at = this.now().toISOString()
    await tx.run(
      `INSERT INTO sync_state (scope, cursor, etag, bootstrapped_at, last_sync_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (scope) DO UPDATE SET cursor = excluded.cursor, etag = excluded.etag, last_sync_at = excluded.last_sync_at,
         bootstrapped_at = COALESCE(excluded.bootstrapped_at, sync_state.bootstrapped_at)`,
      [scope, cursor, etag, bootstrapped ? at : null, at],
    )
  }
}
