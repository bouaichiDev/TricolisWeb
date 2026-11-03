import type { Db } from './db'

/** Au-delà, un téléchargement repart de la page 1 : son curseur et ses lignes sont trop anciens pour faire foi. */
export const CHECKPOINT_MAX_AGE_MS = 24 * 3_600_000

export interface Checkpoint {
  /** Le téléchargement en cours : ses lignes portent ce numéro, le balayage s'y fie. */
  generation: number
  nextToken: string
  /** Le curseur de sa première page : le seul qui ne perd rien de ce qui arrive pendant le téléchargement. */
  firstCursor: string
  startedAt: string
}

interface CheckpointRow {
  generation: number
  next_token: string
  first_cursor: string
  started_at: string
}

/**
 * Où en est le téléchargement d'un périmètre. Écrit dans la transaction de
 * chaque page : une page est confirmée avec son point de reprise, ou pas du tout. Une
 * interruption, un redémarrage ou un 429 reprennent donc au jeton suivant.
 */
export class BootstrapCheckpoints {
  constructor(private readonly db: Db) {}

  /** Le point de reprise encore valable ; expiré, il disparaît et rien ne s'y réfère plus. */
  async active(scope: string, now: Date): Promise<Checkpoint | null> {
    const row = await this.db.first<CheckpointRow>('SELECT generation, next_token, first_cursor, started_at FROM bootstrap_checkpoints WHERE scope = ?', [scope])
    if (row === null) return null
    if (now.getTime() - Date.parse(row.started_at) >= CHECKPOINT_MAX_AGE_MS) {
      await this.clear(this.db, scope)
      return null
    }
    return { generation: row.generation, nextToken: row.next_token, firstCursor: row.first_cursor, startedAt: row.started_at }
  }

  async save(tx: Db, scope: string, checkpoint: Checkpoint): Promise<void> {
    await tx.run(
      `INSERT INTO bootstrap_checkpoints (scope, generation, next_token, first_cursor, started_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (scope) DO UPDATE SET generation = excluded.generation, next_token = excluded.next_token, first_cursor = excluded.first_cursor, started_at = excluded.started_at`,
      [scope, checkpoint.generation, checkpoint.nextToken, checkpoint.firstCursor, checkpoint.startedAt],
    )
  }

  async clear(db: Db, scope: string): Promise<void> {
    await db.run('DELETE FROM bootstrap_checkpoints WHERE scope = ?', [scope])
  }
}
