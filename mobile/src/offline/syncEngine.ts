import { EntityCache } from './cache'
import type { Db } from './db'
import { Outbox } from './outbox'
import type { SyncTransport, TransportFailure } from './transport'
import { TransportError } from './transport'

const BATCH = 200

export interface SyncReport {
  pushed: number
  accepted: number
  rejected: number
  conflicts: number
  retried: number
  pulled: number
  error: TransportFailure | null
}

interface EngineOptions {
  db: Db
  transport: SyncTransport
  /** Les périmètres à tenir à jour (`depot:<id>`, `driver`). */
  scopes: () => string[]
  now?: () => Date
}

/**
 * Synchronise : d'abord l'envoi (l'outbox, dans l'ordre, par lots de 200),
 * puis la réception (téléchargement initial ou changements depuis le curseur).
 *
 * Un passage à la fois. Une panne réseau ou d'authentification arrête le
 * passage sans rien perdre : l'outbox reste en attente, le curseur n'avance
 * pas. Un périmètre refusé est effacé du cache (dépôt retiré, tournée
 * réaffectée).
 */
export class SyncEngine {
  private readonly outbox: Outbox
  private readonly cache: EntityCache
  private running: Promise<SyncReport> | null = null

  constructor(private readonly options: EngineOptions) {
    this.outbox = new Outbox(options.db, options.now)
    this.cache = new EntityCache(options.db)
  }

  run(): Promise<SyncReport> {
    this.running ??= this.pass().finally(() => { this.running = null })
    return this.running
  }

  private async pass(): Promise<SyncReport> {
    const report: SyncReport = { pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: null }

    try {
      await this.push(report)
      for (const scope of this.options.scopes()) await this.pull(scope, report)
    } catch (error) {
      if (!(error instanceof TransportError)) throw error
      report.error = error.kind
    }

    return report
  }

  private async push(report: SyncReport): Promise<void> {
    for (;;) {
      const batch = await this.outbox.nextBatch(BATCH)
      if (batch.length === 0) return

      const results = await this.options.transport.push(batch)
      await this.outbox.record(results)
      report.pushed += batch.length
      results.forEach((result) => {
        if (result.result === 'accepted') report.accepted++
        if (result.result === 'rejected') report.rejected++
        if (result.result === 'conflict') report.conflicts++
        if (result.result === 'retry') report.retried++
      })

      // Le serveur a demandé de réessayer : on n'insiste pas dans ce passage.
      if (results.some((result) => result.result === 'retry')) return
    }
  }

  private async pull(scope: string, report: SyncReport): Promise<void> {
    const { db, transport } = this.options
    const state = await db.first<{ cursor: string | null }>('SELECT cursor FROM sync_state WHERE scope = ?', [scope])

    try {
      if (state?.cursor) {
        const changes = await transport.changes(scope, state.cursor)
        await db.transaction(async (tx) => {
          report.pulled += await this.cache.applyRows(tx, changes.upserts, scope)
          for (const tombstone of changes.tombstones) await this.cache.remove(tx, tombstone.type, tombstone.id)
          await this.saveCursor(tx, scope, changes.cursor)
        })
        return
      }

      await this.bootstrap(scope, report)
    } catch (error) {
      if (error instanceof TransportError && error.kind === 'scope') {
        await db.transaction((tx) => this.cache.dropScope(tx, scope))
        return
      }
      throw error
    }
  }

  private async bootstrap(scope: string, report: SyncReport): Promise<void> {
    let after: string | null = null
    let firstCursor: string | null = null

    do {
      const page = await this.options.transport.bootstrap(scope, after)
      firstCursor ??= page.cursor
      await this.options.db.transaction(async (tx) => {
        if (page.referentials !== null) await this.cache.saveReferential(tx, page.referentials)
        report.pulled += await this.cache.applyRows(tx, page.entities, scope)
        if (page.complete) await this.saveCursor(tx, scope, firstCursor as string, true)
      })
      after = page.complete ? null : page.next
    } while (after !== null)
  }

  private async saveCursor(tx: Db, scope: string, cursor: string, bootstrapped = false): Promise<void> {
    const at = (this.options.now ?? (() => new Date()))().toISOString()
    await tx.run(
      `INSERT INTO sync_state (scope, cursor, bootstrapped_at, last_sync_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (scope) DO UPDATE SET cursor = excluded.cursor, last_sync_at = excluded.last_sync_at,
         bootstrapped_at = COALESCE(excluded.bootstrapped_at, sync_state.bootstrapped_at)`,
      [scope, cursor, bootstrapped ? at : null, at],
    )
  }
}
