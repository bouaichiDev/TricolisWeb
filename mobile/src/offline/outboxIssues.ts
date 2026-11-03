import type { Db } from './db'
import { newOperationId } from './ids'
import { type OperationContext, operationContext } from './operationContext'
import { STUCK, stuckParams } from './outboxHolds'
import type { OutboxStatus } from './outboxRows'
import type { PushResult } from './transport'

/** Une opération à traiter : conflit, refus, ou tentatives à l'écart de la file. */
export interface Issue {
  operationId: string
  type: string
  status: OutboxStatus
  occurredAt: string
  payload: Record<string, unknown>
  context: OperationContext
  code: string | null
  message: string | null
  /** La valeur du serveur, quand il l'a donnée. */
  current: unknown
  media: { sha256: string; path: string; status: string }[]
  /** Le prochain essai automatique de ses fichiers en échec, s'il y en a un. */
  retryAt: string | null
  /** Un nouvel envoi a un sens : rien de ce qu'elle a vu n'est dépassé, ni rien dont elle dépend en suspens. */
  resendable: boolean
  /** On peut la retirer de la liste. Pas une preuve refusée : elle reste lisible. */
  dismissible: boolean
}

interface IssueRow {
  seq: number
  operation_id: string
  type: string
  target_type: string | null
  target_id: string | null
  payload: string
  depends_on: string
  waits_for: string
  entity_version: number | null
  occurred_at: string
  status: OutboxStatus
  result: string | null
  context: string | null
}

const GONE_FILE = 'media_missing'
const DEPENDENCY = 'dependency_failed'
const IN_SUSPENSE: OutboxStatus[] = ['conflict', 'rejected']

const parse = (row: IssueRow) => (row.result === null ? null : (JSON.parse(row.result) as PushResult))
const sawOldState = (row: IssueRow) => row.entity_version !== null || Object.keys(JSON.parse(row.payload) as object).some((key) => key.startsWith('expected'))

/**
 * Ce que l'agent doit traiter : toutes les opérations en conflit ou refusées,
 * sans plafond (le journal, lui, ne montre que les dernières), et les gestes qu'on
 * peut y faire. Jamais de fusion automatique : l'agent tranche, le serveur juge.
 */
export class OutboxIssues {
  constructor(private readonly db: Db, private readonly now: () => Date = () => new Date()) {}

  async list(): Promise<Issue[]> {
    const rows = await this.db.all<IssueRow>(
      `SELECT * FROM outbox WHERE status IN ('conflict', 'rejected') OR ${STUCK} ORDER BY seq DESC`, stuckParams(this.now()))
    if (rows.length === 0) return []

    const media = await this.db.all<{ sha256: string; path: string; status: string; operation_id: string; next_attempt_at: string | null }>(
      `SELECT sha256, path, status, operation_id, next_attempt_at FROM media WHERE operation_id IN (${rows.map(() => '?').join(', ')})`, rows.map((row) => row.operation_id))
    const statuses = await this.statusesOf(rows.flatMap((row) => JSON.parse(row.depends_on) as string[]))

    return Promise.all(rows.map(async (row) => {
      const result = parse(row)
      const own = media.filter((entry) => entry.operation_id === row.operation_id)
      const files = own.map(({ sha256, path, status }) => ({ sha256, path, status }))
      const retries = own.flatMap((entry) => (entry.status === 'pending' && entry.next_attempt_at !== null ? [entry.next_attempt_at] : [])).sort()
      const blocked = (JSON.parse(row.depends_on) as string[]).some((id) => IN_SUSPENSE.includes(statuses.get(id) as OutboxStatus))

      return {
        operationId: row.operation_id, type: row.type, status: row.status, occurredAt: row.occurred_at, payload: JSON.parse(row.payload) as Record<string, unknown>,
        context: row.context === null ? await operationContext(this.db, this.described(row)) : (JSON.parse(row.context) as OperationContext),
        code: result?.code ?? null, message: result?.message ?? null, current: result?.current ?? null, media: files,
        retryAt: row.status === 'pending' ? retries[0] ?? null : null,
        resendable: row.status !== 'pending' && result?.code !== GONE_FILE && !sawOldState(row) && !blocked,
        dismissible: row.status === 'conflict' || (row.status === 'rejected' && files.length === 0),
      }
    }))
  }

  /** Les opérations en attente à montrer « à traiter » : le compteur de l'accueil, sans tout relire. */
  async stuck(): Promise<number> {
    return (await this.db.first<{ total: number }>(`SELECT COUNT(*) AS total FROM outbox WHERE ${STUCK}`, stuckParams(this.now())))?.total ?? 0
  }

  /** Ce qu'un changement de compte effacerait, fichiers d'un conflit écarté compris : jamais sans le dire. */
  async atRisk(): Promise<{ operations: number; media: number }> {
    const row = await this.db.first<{ operations: number; media: number }>(
      `SELECT (SELECT COUNT(*) FROM outbox WHERE status IN ('conflict', 'rejected')
           OR (status = 'resolved' AND operation_id IN (SELECT operation_id FROM media WHERE status <> 'purged'))) AS operations,
         (SELECT COUNT(*) FROM media JOIN outbox ON outbox.operation_id = media.operation_id
           WHERE media.status <> 'purged' AND outbox.status IN ('conflict', 'rejected', 'resolved')) AS media`)
    return row ?? { operations: 0, media: 0 }
  }

  /** Garder la valeur du serveur : retirée de la liste, rien n'est renvoyé. Une preuve refusée reste. */
  async dismiss(operationId: string): Promise<void> {
    await this.db.run(
      `UPDATE outbox SET status = 'resolved', updated_at = ? WHERE operation_id = ?
         AND (status = 'conflict' OR (status = 'rejected' AND operation_id NOT IN (SELECT operation_id FROM media)))`,
      [this.now().toISOString(), operationId])
  }

  /** Retenter tout de suite une opération mise à l'écart ou retenue par un fichier : le délai repart de zéro. Deux appuis valent un. */
  async retryNow(operationId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      const { changes } = await tx.run("UPDATE outbox SET attempts = 0, retry_since = NULL, updated_at = ? WHERE operation_id = ? AND status = 'pending'", [this.now().toISOString(), operationId])
      if (changes > 0) await tx.run("UPDATE media SET failures = 0, next_attempt_at = NULL WHERE operation_id = ? AND status = 'pending'", [operationId])
    })
  }

  /**
   * Renvoyer : une nouvelle opération (le serveur a déjà répondu à l'ancienne, sa
   * réponse serait rejouée), à l'heure d'origine du geste, avec ses fichiers, et ce
   * qui n'a été rejeté que parce que celle-ci l'était. Les anciennes ne s'affichent plus.
   */
  async resend(operationId: string): Promise<string> {
    return this.db.transaction(async (tx) => {
      // Un second appui : déjà renvoyée, une nouvelle opération serait un doublon que le serveur ne peut pas rapprocher.
      const current = await tx.first<{ status: OutboxStatus }>('SELECT status FROM outbox WHERE operation_id = ?', [operationId])
      if (!IN_SUSPENSE.includes(current?.status as OutboxStatus)) return operationId

      const at = this.now().toISOString()
      const fresh = new Map<string, string>()
      const family = await this.family(tx, operationId)
      const statuses = await this.statusesOf(family.flatMap((row) => JSON.parse(row.depends_on) as string[]), tx)

      for (const row of family) {
        const id = newOperationId()
        fresh.set(row.operation_id, id)
        // Une dépendance tranchée ou refusée ne retient plus ; une dépendance renvoyée suit son nouvel identifiant.
        const dependsOn = (JSON.parse(row.depends_on) as string[]).map((before) => fresh.get(before) ?? before)
          .filter((before) => [...fresh.values()].includes(before) || !['rejected', 'conflict', 'resolved'].includes(statuses.get(before) ?? ''))
        await tx.run(
          `INSERT INTO outbox (operation_id, type, target_type, target_id, payload, depends_on, waits_for, entity_version, occurred_at, updated_at, context)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, row.type, row.target_type, row.target_id, row.payload, JSON.stringify(dependsOn), row.waits_for, row.entity_version, row.occurred_at, at, row.context],
        )
        await tx.run("UPDATE outbox SET status = 'resolved', updated_at = ? WHERE operation_id = ?", [at, row.operation_id])
        await tx.run("UPDATE media SET operation_id = ?, attempts = 0, failures = 0, next_attempt_at = NULL, status = CASE WHEN document_id IS NULL THEN 'pending' ELSE 'uploaded' END WHERE operation_id = ?", [id, row.operation_id])
      }
      return fresh.get(operationId) as string
    })
  }

  /** L'opération, et de proche en proche celles rejetées parce qu'elles en dépendaient. */
  private async family(tx: Db, operationId: string): Promise<IssueRow[]> {
    const rejected = await tx.all<IssueRow>("SELECT * FROM outbox WHERE status = 'rejected' OR operation_id = ? ORDER BY seq", [operationId])
    const ids = new Set([operationId])
    return rejected.filter((row) => {
      if (row.operation_id === operationId) return true
      const follows = parse(row)?.code === DEPENDENCY && (JSON.parse(row.depends_on) as string[]).some((before) => ids.has(before))
      if (follows) ids.add(row.operation_id)
      return follows
    })
  }

  private async statusesOf(ids: string[], db: Db = this.db): Promise<Map<string, OutboxStatus>> {
    const unique = [...new Set(ids)]
    if (unique.length === 0) return new Map()
    const rows = await db.all<{ operation_id: string; status: OutboxStatus }>(
      `SELECT operation_id, status FROM outbox WHERE operation_id IN (${unique.map(() => '?').join(', ')})`, unique)
    return new Map(rows.map((row) => [row.operation_id, row.status]))
  }

  private described(row: IssueRow) {
    const target = row.target_type === null ? null : { type: row.target_type, id: row.target_id ?? undefined }
    return { target, payload: JSON.parse(row.payload) as Record<string, unknown> }
  }
}
