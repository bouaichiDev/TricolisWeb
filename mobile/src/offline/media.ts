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
    await (tx ?? this.db).run(
      'INSERT INTO media (sha256, path, operation_id) VALUES (?, ?, ?) ON CONFLICT (sha256) DO NOTHING',
      [media.sha256, media.path, media.operationId],
    )
  }

  async pending(): Promise<PendingMedia[]> {
    return this.db.all<PendingMedia>(
      "SELECT sha256, path, operation_id AS operationId FROM media WHERE status = 'pending' ORDER BY rowid",
    )
  }

  async markUploaded(sha256: string, documentId: string): Promise<void> {
    await this.db.run("UPDATE media SET status = 'uploaded', document_id = ?, attempts = attempts + 1 WHERE sha256 = ?", [documentId, sha256])
  }

  /** Le fichier a disparu de l'appareil : le média et l'opération qui le cite ne partiront pas. */
  async markMissing(sha256: string): Promise<void> {
    await this.db.run("UPDATE media SET status = 'missing' WHERE sha256 = ?", [sha256])
  }
}
