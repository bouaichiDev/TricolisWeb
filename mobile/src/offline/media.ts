import type { Db } from './db'

export interface PendingMedia {
  sha256: string
  path: string
  operationId: string
}

/**
 * Les médias pris hors ligne (photos, signatures) en attente d'envoi. Un
 * média est enregistré dans la même transaction que l'opération qui le cite ;
 * il part avant elle (`sync/media`), et l'opération ne cite que son empreinte.
 */
export class MediaStore {
  constructor(private readonly db: Db) {}

  async add(tx: Db | undefined, media: PendingMedia): Promise<void> {
    // Le même fichier repris par une nouvelle opération (après un rejet) la suit ; déjà envoyé, il le reste.
    await (tx ?? this.db).run(
      `INSERT INTO media (sha256, path, operation_id) VALUES (?, ?, ?)
       ON CONFLICT (sha256) DO UPDATE SET operation_id = excluded.operation_id, path = excluded.path,
         status = CASE WHEN media.status = 'uploaded' THEN 'uploaded' ELSE 'pending' END,
         attempts = CASE WHEN media.status = 'uploaded' THEN media.attempts ELSE 0 END,
         failures = 0, next_attempt_at = NULL`,
      [media.sha256, media.path, media.operationId],
    )
  }

  /** Les médias à envoyer, pour des opérations encore en attente (une opération rejetée n'en a plus besoin). */
  async pending(): Promise<PendingMedia[]> {
    return this.db.all<PendingMedia>(
      `SELECT media.sha256, media.path, media.operation_id AS operationId FROM media
       JOIN outbox ON outbox.operation_id = media.operation_id AND outbox.status = 'pending'
       WHERE media.status = 'pending' ORDER BY media.rowid`,
    )
  }

  /**
   * Ceux dont l'heure est venue : les fichiers en échec attendent leur délai, et passent
   * après les autres, pour qu'un fichier qui ne part jamais n'en affame aucun.
   */
  async due(now: Date): Promise<PendingMedia[]> {
    return this.db.all<PendingMedia>(
      `SELECT media.sha256, media.path, media.operation_id AS operationId FROM media
       JOIN outbox ON outbox.operation_id = media.operation_id AND outbox.status = 'pending'
       WHERE media.status = 'pending' AND (media.next_attempt_at IS NULL OR media.next_attempt_at <= ?)
       ORDER BY media.failures, media.rowid`,
      [now.toISOString()],
    )
  }

  async markUploaded(sha256: string, documentId: string): Promise<void> {
    await this.db.run("UPDATE media SET status = 'uploaded', document_id = ?, attempts = attempts + 1, failures = 0, next_attempt_at = NULL WHERE sha256 = ?", [documentId, sha256])
  }

  /** Un échec de plus sur ce fichier ; `nextAttempt` donne l'heure du prochain essai d'après leur nombre. */
  async markFailed(sha256: string, nextAttempt: (failures: number) => Date): Promise<void> {
    const failures = ((await this.db.first<{ failures: number }>('SELECT failures FROM media WHERE sha256 = ?', [sha256]))?.failures ?? 0) + 1
    await this.db.run('UPDATE media SET failures = ?, next_attempt_at = ? WHERE sha256 = ?', [failures, nextAttempt(failures).toISOString(), sha256])
  }

  /** Les médias envoyés dont l'opération est acceptée : le fichier local peut partir. */
  async acknowledged(): Promise<PendingMedia[]> {
    return this.db.all<PendingMedia>(
      `SELECT media.sha256, media.path, media.operation_id AS operationId FROM media
       JOIN outbox ON outbox.operation_id = media.operation_id AND outbox.status = 'accepted' WHERE media.status = 'uploaded'`,
    )
  }

  /**
   * Les fichiers d'une opération tranchée depuis avant `before` (`resolved` : plus rien à
   * renvoyer) : la rétention peut les effacer. Par tranches, et jamais celui qu'une opération
   * encore en suspens cite aussi, le même fichier ayant pu servir à deux gestes.
   */
  async resolvedBefore(before: Date, limit = 500): Promise<PendingMedia[]> {
    return this.db.all<PendingMedia>(
      `SELECT media.sha256, media.path, media.operation_id AS operationId FROM media
       JOIN outbox ON outbox.operation_id = media.operation_id AND outbox.status = 'resolved'
       WHERE media.status <> 'purged' AND outbox.updated_at < ?
         AND NOT EXISTS (SELECT 1 FROM outbox AS other WHERE other.status IN ('pending', 'conflict', 'rejected') AND instr(other.payload, media.sha256) > 0)
       LIMIT ?`,
      [before.toISOString(), limit],
    )
  }

  async markPurged(sha256: string): Promise<void> {
    await this.db.run("UPDATE media SET status = 'purged' WHERE sha256 = ?", [sha256])
  }

  /** Un refus du serveur de plus ; rend le nombre de tentatives refusées. */
  async markRefused(sha256: string): Promise<number> {
    await this.db.run('UPDATE media SET attempts = attempts + 1 WHERE sha256 = ?', [sha256])
    return (await this.db.first<{ attempts: number }>('SELECT attempts FROM media WHERE sha256 = ?', [sha256]))?.attempts ?? 0
  }

  /** Le fichier a disparu de l'appareil, ou le serveur le refuse : le média et l'opération qui le cite ne partiront pas. */
  async markMissing(sha256: string): Promise<void> {
    await this.db.run("UPDATE media SET status = 'missing' WHERE sha256 = ?", [sha256])
  }
}
