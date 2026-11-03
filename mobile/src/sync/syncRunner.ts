import { Backoff } from '@/offline/backoff'
import type { JournalEntry, OutboxStatus } from '@/offline/outbox'
import type { SyncReport } from '@/offline/syncEngine'

import { Debounce } from './debounce'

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

/** Un passage de temps en temps tant que l'application est active : une opération restée en attente repart sans attendre un geste. */
export const FOREGROUND_MS = 5 * 60_000
/** Après une écriture : on attend que les scans s'espacent, sans jamais dépasser `MAX_WAIT_MS`. */
export const DEBOUNCE_MS = 3_000
export const MAX_WAIT_MS = 15_000

/**
 * Décide quand synchroniser : à la demande, au retour du réseau ou de
 * l'application, peu après une écriture, régulièrement au premier plan, et après
 * un échec selon le délai de reprise. Une demande pendant un passage en fait
 * repartir un à la fin : ce qu'il n'a pas vu ne reste pas sans envoi. Après un 401
 * ou un 403 d'accès, plus de nouvelle tentative : la session se termine,
 * l'outbox reste intacte. Application trop ancienne : pas de reprises rapprochées.
 */
export class SyncRunner {
  private readonly backoff = new Backoff()
  private readonly listeners = new Set<(snapshot: SyncSnapshot) => void>()
  private active: Promise<SyncReport | null> | null = null
  private rerun = false
  private cancelRetry: (() => void) | null = null
  private cancelTick: (() => void) | null = null
  private readonly soon: Debounce
  private stopped = false
  private state: SyncSnapshot = { running: false, counts: EMPTY, journal: [], lastReport: null, lastSyncAt: null, retryInMs: null }

  constructor(private readonly deps: RunnerDeps) {
    this.soon = new Debounce((work, ms) => this.schedule(work, ms), () => this.clock().getTime(), DEBOUNCE_MS, MAX_WAIT_MS)
  }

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

  /** Tout de suite : à la main, au retour du réseau. Pendant un passage, en demande un de plus. */
  sync(): Promise<SyncReport | null> {
    if (this.stopped) return Promise.resolve(null)
    if (this.active !== null) {
      this.rerun = true
      return this.active
    }
    this.soon.cancel()
    this.cancelRetry?.()
    this.cancelRetry = null
    this.active = this.passes().finally(() => { this.active = null })
    return this.active
  }

  /**
   * Bientôt : après une écriture locale. Des scans rapprochés ne font qu'un
   * passage. Pendant un délai de reprise, une écriture n'insiste pas auprès d'un
   * serveur en panne : le délai décide, et le retour du réseau relance tout de suite.
   */
  syncSoon(): void {
    if (this.stopped || (this.cancelRetry !== null && this.backoff.attempts > 0)) return
    this.soon.request(() => { void this.sync() })
  }

  /** L'application passe au premier plan, ou le quitte : ce qui attendait une écriture part avant la suspension. */
  setForeground(active: boolean): void {
    this.cancelTick?.()
    this.cancelTick = null
    if (active) return this.tick()
    if (this.soon.pending) void this.sync()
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
    this.cancelTick?.()
    this.cancelTick = null
    this.soon.cancel()
  }

  private tick(): void {
    if (this.stopped) return
    this.cancelTick = this.schedule(() => {
      void this.sync()
      this.tick()
    }, FOREGROUND_MS)
  }

  private async passes(): Promise<SyncReport> {
    let report: SyncReport
    do {
      this.rerun = false
      report = await this.pass()
    } while (this.rerun && report.error === null && !this.stopped)

    this.rerun = false
    this.settle(report)
    return report
  }

  private async pass(): Promise<SyncReport> {
    this.update({ running: true, retryInMs: null })
    let report: SyncReport
    try {
      report = await this.deps.engine.run()
    } catch {
      // Imprévu (base occupée, réponse inattendue) : traité comme une panne, on réessaiera.
      report = { pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: 'network' }
    }
    const at = this.clock().toISOString()
    this.update({ running: false, lastReport: report, lastSyncAt: report.error === null ? at : this.state.lastSyncAt })
    await this.refresh().catch(() => undefined)
    return report
  }

  private settle(report: SyncReport): void {
    if (report.error === 'auth' || report.error === 'revoked') {
      this.stop()
      this.deps.onSessionEnd(report.error === 'auth' ? 'expired' : 'revoked')
    } else if (report.error === 'upgrade') {
      this.backoff.succeed()
    } else if (report.error !== null || report.retried > 0) {
      this.retryLater()
    } else {
      this.backoff.succeed()
    }
  }

  private retryLater(): void {
    const delay = this.backoff.fail()
    this.cancelRetry?.()
    this.cancelRetry = this.schedule(() => {
      this.cancelRetry = null
      void this.sync()
    }, delay)
    this.update({ retryInMs: delay })
  }

  private clock(): Date {
    return (this.deps.now ?? (() => new Date()))()
  }

  private schedule(work: () => void, ms: number): () => void {
    if (this.deps.schedule) return this.deps.schedule(work, ms)
    const id = setTimeout(work, ms)
    return () => clearTimeout(id)
  }

  private update(patch: Partial<SyncSnapshot>): void {
    this.state = { ...this.state, ...patch }
    this.listeners.forEach((listener) => listener(this.state))
  }
}
