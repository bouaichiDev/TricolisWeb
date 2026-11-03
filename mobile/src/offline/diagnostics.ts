import type { Db } from './db'
import type { SyncReport } from './syncEngine'

/** Les compteurs d'une journée. Jamais une donnée métier : des nombres, un horaire, une classe de panne. */
interface Day {
  passes: number
  durationMs: number
  bytesSent: number
  bytesReceived: number
  failures: Record<string, number>
}

export interface DiagnosticsView extends Day {
  windowDays: number
  lastDurationMs: number | null
  lastSuccessAt: string | null
  lastFailure: string | null
  /** Opérations en attente d'envoi. */
  queue: number
  /** Conflits et refus à traiter. */
  issues: number
  mediaFiles: number
  mediaBytes: number
  /** Ce que la rétention locale a retiré depuis toujours : traçable, sans donnée métier. */
  purgedOperations: number
  purgedFiles: number
}

interface Store {
  get<T>(key: string): Promise<T | null>
  set(key: string, value: unknown): Promise<void>
}

const WINDOW_DAYS = 7
const DAYS = 'diagnostics.days'
const LAST = 'diagnostics.last'
const PURGED = 'diagnostics.purged'

const emptyDay = (): Day => ({ passes: 0, durationMs: 0, bytesSent: 0, bytesReceived: 0, failures: {} })

/**
 * Compteurs glissants du fonctionnement de la synchronisation, dans `settings` :
 * passages, durées, octets, pannes par classe, dernier succès. Faute de mesure
 * de batterie, passages et durées en tiennent lieu. Un compteur qui échoue
 * n'arrête jamais la synchronisation.
 */
export class Diagnostics {
  private sent = 0
  private received = 0

  constructor(private readonly db: Db, private readonly settings: Store, private readonly now: () => Date = () => new Date(), private readonly mediaDiskBytes: () => Promise<number> = async () => 0) {}

  traffic(sent: number, received: number): void {
    this.sent += sent
    this.received += received
  }

  /** `report` nul : le passage a échoué sur une panne imprévue. */
  async recordPass(report: SyncReport | null, durationMs: number): Promise<void> {
    const today = this.now().toISOString().slice(0, 10)
    const first = new Date(this.now().getTime() - (WINDOW_DAYS - 1) * 86_400_000).toISOString().slice(0, 10)
    const stored = (await this.settings.get<Record<string, Day>>(DAYS)) ?? {}
    const days = Object.fromEntries(Object.entries(stored).filter(([day]) => day >= first))
    const day = days[today] ?? emptyDay()
    const failure = report === null ? 'unexpected' : report.error

    days[today] = {
      passes: day.passes + 1, durationMs: day.durationMs + durationMs,
      bytesSent: day.bytesSent + this.sent, bytesReceived: day.bytesReceived + this.received,
      failures: failure === null ? day.failures : { ...day.failures, [failure]: (day.failures[failure] ?? 0) + 1 },
    }
    this.sent = 0
    this.received = 0
    const last = await this.settings.get<{ success: string | null }>(LAST)
    await this.settings.set(DAYS, days)
    await this.settings.set(LAST, { success: failure === null ? this.now().toISOString() : last?.success ?? null, durationMs, failure })
  }

  /** Une purge de la rétention locale, ajoutée au total. */
  async recordPurge(operations: number, files: number): Promise<void> {
    const purged = await this.settings.get<{ operations: number; files: number }>(PURGED)
    await this.settings.set(PURGED, { operations: (purged?.operations ?? 0) + operations, files: (purged?.files ?? 0) + files, at: this.now().toISOString() })
  }

  async read(): Promise<DiagnosticsView> {
    const days = Object.values((await this.settings.get<Record<string, Day>>(DAYS)) ?? {})
    const last = await this.settings.get<{ success: string | null; durationMs: number; failure: string | null }>(LAST)
    const sum = days.reduce((total, day) => ({
      passes: total.passes + day.passes, durationMs: total.durationMs + day.durationMs,
      bytesSent: total.bytesSent + day.bytesSent, bytesReceived: total.bytesReceived + day.bytesReceived,
      failures: Object.entries(day.failures).reduce((all, [kind, count]) => ({ ...all, [kind]: (all[kind] ?? 0) + count }), total.failures),
    }), emptyDay())
    const purged = await this.settings.get<{ operations: number; files: number }>(PURGED)
    const counts = await this.db.first<{ queue: number; issues: number; files: number }>(
      `SELECT (SELECT COUNT(*) FROM outbox WHERE status = 'pending') AS queue,
         (SELECT COUNT(*) FROM outbox WHERE status IN ('conflict', 'rejected')) AS issues,
         (SELECT COUNT(*) FROM media WHERE status IN ('pending', 'uploaded', 'missing')) AS files`)

    return {
      ...sum, windowDays: WINDOW_DAYS, lastDurationMs: last?.durationMs ?? null, lastSuccessAt: last?.success ?? null, lastFailure: last?.failure ?? null,
      queue: counts?.queue ?? 0, issues: counts?.issues ?? 0, mediaFiles: counts?.files ?? 0, mediaBytes: await this.mediaDiskBytes().catch(() => 0),
      purgedOperations: purged?.operations ?? 0, purgedFiles: purged?.files ?? 0,
    }
  }
}
