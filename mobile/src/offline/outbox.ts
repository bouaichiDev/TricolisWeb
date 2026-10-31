import type { Db } from './db'
import type { OutgoingOperation, PushResult } from './transport'
import { newOperationId } from './ids'

/** Refus temporaires tolérés avant d'abandonner une opération. */
export const MAX_RETRIES = 20

/** Ce que le serveur répondrait à une opération dont une dépendance n'a pas été acceptée. */
const DEPENDENCY_FAILED = JSON.stringify({ result: 'rejected', code: 'dependency_failed', message: 'Une opération dont celle-ci dépend n’a pas été acceptée.' })

/** `resolved` : un conflit que l'agent a tranché en gardant la valeur du serveur. */
export type OutboxStatus = 'pending' | 'accepted' | 'rejected' | 'conflict' | 'resolved'

export interface NewOperation {
  type: string
  target?: { type: string; id: string } | null
  payload: Record<string, unknown>
  dependsOn?: string[]
  entityVersion?: number | null
}

export interface JournalEntry {
  operationId: string
  type: string
  status: OutboxStatus
  occurredAt: string
  message: string | null
}

/** Une opération telle que l'écran la recouvre sur l'état serveur. */
export interface TargetOperation {
  operationId: string
  type: string
  status: OutboxStatus
  payload: Record<string, unknown>
  entityVersion: number | null
  result: PushResult | null
  /** Heure de l'appareil quand l'opération a été faite. */
  occurredAt: string
}

interface OutboxRow {
  operation_id: string
  type: string
  target_type: string | null
  target_id: string | null
  payload: string
  depends_on: string
  entity_version: number | null
  occurred_at: string
}

/**
 * Les opérations écrites hors ligne, dans l'ordre où elles ont été faites.
 *
 * Une opération reste `pending` jusqu'à ce que le serveur l'ait acceptée,
 * rejetée ou mise en conflit ; elle n'est jamais « confirmée » localement.
 * Écrite dans la même transaction que la modification locale qu'elle porte.
 */
export class Outbox {
  constructor(private readonly db: Db, private readonly now: () => Date = () => new Date()) {}

  /** `tx` : la transaction de la modification locale ; sinon la base. */
  async enqueue(tx: Db | undefined, operation: NewOperation): Promise<string> {
    const id = newOperationId()
    const at = this.now().toISOString()
    await (tx ?? this.db).run(
      `INSERT INTO outbox (operation_id, type, target_type, target_id, payload, depends_on, entity_version, occurred_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, operation.type, operation.target?.type ?? null, operation.target?.id ?? null, JSON.stringify(operation.payload),
        JSON.stringify(operation.dependsOn ?? []), operation.entityVersion ?? null, at, at],
    )
    return id
  }

  /** Les prochaines opérations à envoyer ; une opération dont le média n'est pas encore envoyé attend. */
  async nextBatch(limit: number): Promise<OutgoingOperation[]> {
    const rows = await this.db.all<OutboxRow>(
      `SELECT * FROM outbox WHERE status = 'pending'
         AND NOT EXISTS (SELECT 1 FROM media WHERE media.operation_id = outbox.operation_id AND media.status = 'pending')
         AND NOT EXISTS (SELECT 1 FROM json_each(outbox.depends_on) AS dependency
           JOIN media AS held ON held.operation_id = dependency.value AND held.status = 'pending')
       ORDER BY seq LIMIT ?`, [limit])

    return rows.map((row) => ({
      operationId: row.operation_id,
      type: row.type,
      target: row.target_type !== null && row.target_id !== null ? { type: row.target_type, id: row.target_id } : null,
      payload: JSON.parse(row.payload) as Record<string, unknown>,
      dependsOn: JSON.parse(row.depends_on) as string[],
      occurredAtDevice: row.occurred_at,
      entityVersion: row.entity_version,
    }))
  }

  /**
   * Enregistre la réponse du serveur ; `retry` laisse l'opération en attente.
   * Au-delà de `MAX_RETRIES` refus temporaires qui lui sont propres (pas
   * `held`, qui attend une autre opération), elle est rejetée sur l'appareil :
   * elle ne bloque plus celles qui la suivent, et le journal le montre.
   *
   * Une opération rejetée ou en conflit fait rejeter, sur l'appareil, celles
   * qui en dépendent — le serveur, qui ne connaît pas toujours la première
   * (rejet sur l'appareil), les ferait attendre sans fin.
   */
  async record(results: PushResult[]): Promise<void> {
    const at = this.now().toISOString()
    await this.db.transaction(async (tx) => {
      for (const result of results) {
        const retry = result.result === 'retry'
        await tx.run('UPDATE outbox SET status = ?, result = ?, attempts = attempts + ?, updated_at = ? WHERE operation_id = ?',
          [retry ? 'pending' : result.result, JSON.stringify(result), retry && result.code === 'held' ? 0 : 1, at, result.operationId])
        if (retry) {
          const gaveUp: PushResult = { operationId: result.operationId, result: 'rejected', code: 'too_many_retries', message: 'Refusée après trop de tentatives.' }
          await tx.run("UPDATE outbox SET status = 'rejected', result = ? WHERE operation_id = ? AND status = 'pending' AND attempts >= ?",
            [JSON.stringify(gaveUp), result.operationId, MAX_RETRIES])
        }
      }
      await this.failDependents(tx, at)
    })
  }

  private async failDependents(tx: Db, at: string): Promise<void> {
    for (;;) {
      const { changes } = await tx.run(
        `UPDATE outbox SET status = 'rejected', result = json_set(?, '$.operationId', operation_id), updated_at = ?
         WHERE status = 'pending' AND EXISTS (
           SELECT 1 FROM json_each(outbox.depends_on) AS dependency
           JOIN outbox AS failed ON failed.operation_id = dependency.value
           WHERE failed.status IN ('rejected', 'conflict', 'resolved'))`,
        [DEPENDENCY_FAILED, at],
      )
      if (changes === 0) return
    }
  }

  /** Les opérations dont celle-ci dépend. */
  async dependenciesOf(operationId: string): Promise<string[]> {
    const row = await this.db.first<{ depends_on: string }>('SELECT depends_on FROM outbox WHERE operation_id = ?', [operationId])
    return row === null ? [] : (JSON.parse(row.depends_on) as string[])
  }

  async counts(): Promise<Record<OutboxStatus, number>> {
    const rows = await this.db.all<{ status: OutboxStatus; total: number }>('SELECT status, COUNT(*) AS total FROM outbox GROUP BY status')
    const counts: Record<OutboxStatus, number> = { pending: 0, accepted: 0, rejected: 0, conflict: 0, resolved: 0 }
    rows.forEach((row) => { counts[row.status] = row.total })
    return counts
  }

  /** Les opérations d'une cible dans ces statuts, dans l'ordre où elles ont été faites. */
  async forTarget(tx: Db | undefined, target: { type: string; id: string }, statuses: OutboxStatus[]): Promise<TargetOperation[]> {
    const rows = await (tx ?? this.db).all<{ operation_id: string; type: string; status: OutboxStatus; payload: string; entity_version: number | null; result: string | null; occurred_at: string }>(
      `SELECT operation_id, type, status, payload, entity_version, result, occurred_at FROM outbox
       WHERE target_type = ? AND target_id = ? AND status IN (${statuses.map(() => '?').join(', ')}) ORDER BY seq`,
      [target.type, target.id, ...statuses],
    )
    return rows.map((row) => ({
      operationId: row.operation_id, type: row.type, status: row.status, payload: JSON.parse(row.payload) as Record<string, unknown>,
      entityVersion: row.entity_version, result: row.result === null ? null : (JSON.parse(row.result) as PushResult), occurredAt: row.occurred_at,
    }))
  }

  /** Un conflit tranché : la valeur du serveur est gardée, l'opération ne s'affiche plus. */
  async resolve(tx: Db | undefined, operationId: string): Promise<void> {
    await (tx ?? this.db).run("UPDATE outbox SET status = 'resolved', updated_at = ? WHERE operation_id = ? AND status = 'conflict'",
      [this.now().toISOString(), operationId])
  }

  /** Le journal : les dernières opérations, les plus récentes d'abord. */
  async journal(limit = 50): Promise<JournalEntry[]> {
    const rows = await this.db.all<{ operation_id: string; type: string; status: OutboxStatus; occurred_at: string; result: string | null }>(
      'SELECT operation_id, type, status, occurred_at, result FROM outbox ORDER BY seq DESC LIMIT ?', [limit])

    return rows.map((row) => {
      const result = row.result === null ? null : (JSON.parse(row.result) as PushResult)
      return { operationId: row.operation_id, type: row.type, status: row.status, occurredAt: row.occurred_at, message: result?.message ?? null }
    })
  }

  /** Purge contrôlée : seulement les opérations acceptées, après la rétention. */
  async purgeAccepted(olderThanDays = 7): Promise<number> {
    const limit = new Date(this.now().getTime() - olderThanDays * 86_400_000).toISOString()
    return (await this.db.run("DELETE FROM outbox WHERE status = 'accepted' AND updated_at < ?", [limit])).changes
  }
}
