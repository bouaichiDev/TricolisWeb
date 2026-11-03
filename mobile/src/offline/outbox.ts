import type { Db } from './db'
import { newOperationId } from './ids'
import { operationContext } from './operationContext'
import { heldOperations, MAX_RETRIES, MEDIA_FAILED, PARK_MS, PARKED, parkedParams } from './outboxHolds'
import { type JournalEntry, type NewOperation, type OperationRow, type OutboxRow, type OutboxStatus, type TargetOperation, toOutgoing, toTargetOperation } from './outboxRows'
import type { OutgoingOperation, PushResult } from './transport'

export type { JournalEntry, NewOperation, OutboxStatus, TargetOperation }
export { MAX_RETRIES, PARK_MS }

/** Refus temporaires continus, et en nombre, avant d'abandonner une opération (renvoi manuel possible). */
export const GIVE_UP_DAYS = 7
const DAY = 86_400_000
const PURGE_SLICE = 1000
const MEDIA_GAVE_UP = 'Une photo de ce geste ne part pas depuis plusieurs jours : elle reste sur l’appareil, renvoyez-la ou signalez-le à votre responsable.'

/** Ce que le serveur répondrait à une opération dont une dépendance n'a pas été acceptée. */
const DEPENDENCY_FAILED = JSON.stringify({ result: 'rejected', code: 'dependency_failed', message: 'Une opération dont celle-ci dépend n’a pas été acceptée.' })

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
    const db = tx ?? this.db
    const context = JSON.stringify(await operationContext(db, operation))
    await db.run(
      `INSERT INTO outbox (operation_id, type, target_type, target_id, payload, depends_on, waits_for, entity_version, occurred_at, updated_at, context)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, operation.type, operation.target?.type ?? null, operation.target?.id ?? null, JSON.stringify(operation.payload),
        JSON.stringify(operation.dependsOn ?? []), JSON.stringify(operation.waitsFor ?? []), operation.entityVersion ?? null, at, at, context],
    )
    return id
  }

  /**
   * Les prochaines opérations à envoyer ; ni celles retenues (média pas encore
   * envoyé, mise à l'écart) ni leur descendance (`heldOperations`). `waitsFor` ne
   * garde que les opérations encore en attente sur l'appareil : abandonnée ici
   * depuis, l'une d'elles n'arrivera jamais au serveur, qui ferait attendre sans fin.
   * `dependsOn` perd ses acceptées, déjà au journal du serveur : une clôture peut citer des
   * centaines de gestes hors ligne, et le serveur n'en lit que `mobile.sync.max_operations`.
   * Les autres restent citées, le serveur en juge ; celles en attente tiennent dans son lot.
   */
  async nextBatch(limit: number): Promise<OutgoingOperation[]> {
    const held = await heldOperations(this.db, this.now())
    const rows = await this.db.all<OutboxRow>(
      `SELECT *, (SELECT json_group_array(waited.value) FROM json_each(outbox.waits_for) AS waited
           JOIN outbox AS other ON other.operation_id = waited.value AND other.status = 'pending') AS still_waiting,
         (SELECT json_group_array(needed.value) FROM json_each(outbox.depends_on) AS needed
           WHERE NOT EXISTS (SELECT 1 FROM outbox AS other WHERE other.operation_id = needed.value AND other.status = 'accepted')) AS still_depending
       FROM outbox WHERE status = 'pending' ORDER BY seq LIMIT ?`, [limit + held.size])

    return rows.filter((row) => !held.has(row.operation_id)).slice(0, limit).map(toOutgoing)
  }

  /**
   * Enregistre la réponse du serveur ; `retry` laisse l'opération en attente. Un
   * refus temporaire ne la rejette jamais à cause d'un compteur : au-delà de
   * `MAX_RETRIES` refus qui lui sont propres (pas `held`, qui attend une autre
   * opération), elle passe à l'écart (retentée à l'heure, sans bloquer les
   * suivantes) ; seule une panne continue de `GIVE_UP_DAYS` jours la fait
   * abandonner, avec renvoi manuel possible.
   *
   * Une opération rejetée ou en conflit fait rejeter, sur l'appareil, celles
   * qui en dépendent — le serveur, qui ne connaît pas toujours la première
   * (rejet sur l'appareil), les ferait attendre sans fin.
   */
  async record(results: PushResult[]): Promise<void> {
    const at = this.now().toISOString()
    const giveUpBefore = new Date(this.now().getTime() - GIVE_UP_DAYS * DAY).toISOString()
    await this.db.transaction(async (tx) => {
      for (const result of results) {
        const retry = result.result === 'retry'
        const own = retry && result.code !== 'held'
        await tx.run('UPDATE outbox SET status = ?, result = ?, attempts = attempts + ?, retry_since = CASE WHEN ? THEN COALESCE(retry_since, ?) ELSE retry_since END, updated_at = ? WHERE operation_id = ?',
          [retry ? 'pending' : result.result, JSON.stringify(result), retry && result.code === 'held' ? 0 : 1, own ? 1 : 0, at, at, result.operationId])
        if (own) {
          const gaveUp: PushResult = { operationId: result.operationId, result: 'rejected', code: 'too_many_retries', message: result.code === MEDIA_FAILED ? MEDIA_GAVE_UP : 'Refusée après trop de tentatives.' }
          await tx.run("UPDATE outbox SET status = 'rejected', result = ? WHERE operation_id = ? AND status = 'pending' AND attempts >= ? AND retry_since <= ?",
            [JSON.stringify(gaveUp), result.operationId, MAX_RETRIES, giveUpBefore])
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

  /** Les opérations à l'écart maintenant : leurs médias ne se retentent qu'à leur tour. */
  async parked(): Promise<Set<string>> {
    const rows = await this.db.all<{ operation_id: string }>(`SELECT operation_id FROM outbox WHERE ${PARKED}`, parkedParams(this.now()))
    return new Set(rows.map((row) => row.operation_id))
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
    const rows = await (tx ?? this.db).all<OperationRow>(
      `SELECT operation_id, type, status, payload, entity_version, result, occurred_at FROM outbox
       WHERE target_type = ? AND target_id = ? AND status IN (${statuses.map(() => '?').join(', ')}) ORDER BY seq`,
      [target.type, target.id, ...statuses],
    )
    return rows.map(toTargetOperation)
  }

  /** Les opérations de ces types dans ces statuts, dans l'ordre où elles ont été faites (cibles sans identifiant). */
  async ofTypes(tx: Db | undefined, types: string[], statuses: OutboxStatus[]): Promise<TargetOperation[]> {
    const rows = await (tx ?? this.db).all<OperationRow>(
      `SELECT operation_id, type, status, payload, entity_version, result, occurred_at FROM outbox
       WHERE type IN (${types.map(() => '?').join(', ')}) AND status IN (${statuses.map(() => '?').join(', ')}) ORDER BY seq`,
      [...types, ...statuses],
    )
    return rows.map(toTargetOperation)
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

  /**
   * Purge contrôlée : seulement les opérations acceptées, après la rétention ; à
   * appeler après une réception réussie, pour que le cache ait repris ce qu'elles
   * montraient. On garde celle dont le fichier n'est pas encore effacé de
   * l'appareil, et celle qui a remplacé un refus sur une entité encore à l'écran
   * (« la dernière opération dit tout » : le vieux refus reviendrait). Par tranches :
   * un gros arriéré ne bloque pas la file de la base, et les écrans, d'un seul coup.
   */
  async purgeAccepted(olderThanDays = 7, slice = PURGE_SLICE): Promise<number> {
    const limit = new Date(this.now().getTime() - olderThanDays * DAY).toISOString()
    const { changes } = await this.db.run(
      `DELETE FROM outbox WHERE operation_id IN (
         SELECT old.operation_id FROM outbox AS old WHERE old.status = 'accepted' AND old.updated_at < ?
           AND old.operation_id NOT IN (SELECT operation_id FROM media WHERE status IN ('pending', 'uploaded'))
           AND NOT (old.target_id IS NOT NULL
             AND EXISTS (SELECT 1 FROM outbox AS refused INDEXED BY outbox_status WHERE refused.status IN ('conflict', 'rejected') AND refused.seq < old.seq
               AND refused.target_type = old.target_type AND refused.target_id = old.target_id)
             AND EXISTS (SELECT 1 FROM entities WHERE entities.type = old.target_type AND entities.id = old.target_id))
           ORDER BY old.seq LIMIT ?)`,
      [limit, slice],
    )
    await this.db.run("DELETE FROM media WHERE status = 'purged' AND operation_id NOT IN (SELECT operation_id FROM outbox)")
    return changes
  }
}
