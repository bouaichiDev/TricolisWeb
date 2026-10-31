import { Backoff } from '@/offline/backoff'
import type { JournalEntry, OutboxStatus } from '@/offline/outbox'
import type { SyncReport } from '@/offline/syncEngine'

export interface SyncSnapshot {
  running: boolean
  counts: Record<OutboxStatus, number>
  journal: JournalEntry[]
  lastReport: SyncReport | null
  lastSyncAt: string | null
  retryInMs: number | null
}

interface RunnerDeps {
  engine: { run(): Promise<SyncReport> }
  outbox: {
    counts(): Promise<Record<OutboxStatus, number>>
    journal(limit?: number): Promise<JournalEntry[]>
    resolve(tx: undefined, operationId: string): Promise<void>
  }
  /** Le serveur a refusé le jeton ou fermé l'accès : la session se termine. */
  onSessionEnd: (reason: 'expired' | 'revoked') => void
  now?: () => Date
  schedule?: (work: () => void, ms: number) => () => void
}

const EMPTY: Record<OutboxStatus, number> = { pending: 0, accepted: 0, rejected: 0, conflict: 0, resolved: 0 }

/**
 * Décide quand synchroniser : à la demande, au retour du réseau ou de
 * l'application, et après un échec selon le délai de reprise. Après un 401
 * ou un 403 d'accès, plus de nouvelle tentative : la session se termine,
 * l'outbox reste intacte.
 */
export class SyncRunner {
  private readonly backoff = new Backoff()
  private readonly listeners = new Set<(snapshot: SyncSnapshot) => void>()
  private cancelRetry: (() => void) | null = null
  private stopped = false
  private state: SyncSnapshot = { running: false, counts: EMPTY, journal: [], lastReport: null, lastSyncAt: null, retryInMs: null }

  constructor(private readonly deps: RunnerDeps) {}

  get snapshot(): SyncSnapshot {
    return this.state
  }

  subscribe(listener: (snapshot: SyncSnapshot) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  /** Relit l'outbox (après une écriture locale, ou à l'ouverture d'un écran). */
  async refresh(): Promise<void> {
    const [counts, journal] = await Promise.all([this.deps.outbox.counts(), this.deps.outbox.journal()])
    this.update({ counts, journal })
  }

  /** Garder la valeur du serveur pour un conflit, depuis le journal. */
  async keepServerValue(operationId: string): Promise<void> {
    await this.deps.outbox.resolve(undefined, operationId)
    await this.refresh()
  }

  async sync(): Promise<SyncReport | null> {
    if (this.stopped) return null
    this.cancelRetry?.()
    this.cancelRetry = null
    this.update({ running: true, retryInMs: null })

    let report: SyncReport
    try {
      report = await this.deps.engine.run()
    } catch {
      // Imprévu (base occupée, réponse inattendue) : traité comme une panne, on réessaiera.
      report = { pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: 'network' }
    }
    const at = (this.deps.now ?? (() => new Date()))().toISOString()
    this.update({ running: false, lastReport: report, lastSyncAt: report.error === null ? at : this.state.lastSyncAt })
    await this.refresh().catch(() => undefined)

    if (report.error === 'auth' || report.error === 'revoked') {
      this.stop()
      this.deps.onSessionEnd(report.error === 'auth' ? 'expired' : 'revoked')
    } else if (report.error !== null || report.retried > 0) {
      this.retryLater()
    } else {
      this.backoff.succeed()
    }

    return report
  }

  /** Une nouvelle session s'ouvre : les synchronisations reprennent. */
  resume(): void {
    this.stopped = false
    this.backoff.succeed()
  }

  stop(): void {
    this.stopped = true
    this.cancelRetry?.()
    this.cancelRetry = null
  }

  private retryLater(): void {
    const delay = this.backoff.fail()
    const schedule = this.deps.schedule ?? ((work, ms) => { const id = setTimeout(work, ms); return () => clearTimeout(id) })
    this.cancelRetry = schedule(() => { void this.sync() }, delay)
    this.update({ retryInMs: delay })
  }

  private update(patch: Partial<SyncSnapshot>): void {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((listener) => listener(this.state))
  }
}
