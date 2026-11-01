import type { Db } from './db'
import { MediaStore } from './media'
import { Outbox } from './outbox'
import { Puller } from './puller'
import type { OutgoingOperation, PushResult, SyncTransport, TransportFailure } from './transport'
import { TransportError } from './transport'

const BATCH = 200


/** Refus d'un même média par le serveur avant de l'abandonner. */
const MEDIA_REFUSALS = 3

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
  /** Le fichier d'un média est-il encore sur l'appareil ? */
  fileExists?: (path: string) => Promise<boolean>
  /** Efface un fichier de l'appareil (images d'une opération accusée). */
  deleteFile?: (path: string) => Promise<void>
  /** Ouvre un média chiffré pour l'envoi : une copie en clair temporaire, effacée par `release`. */
  openMedia?: (path: string) => Promise<{ uri: string; release: () => Promise<void> }>
}

/**
 * Synchronise : d'abord l'envoi (médias, puis l'outbox dans l'ordre, par lots
 * de 200), puis la réception (`Puller`).
 *
 * Un passage à la fois. Une panne réseau ou d'authentification arrête le
 * passage sans rien perdre : l'outbox reste en attente, le curseur n'avance
 * pas. Un lot refusé tel quel est renvoyé opération par opération pour isoler
 * la fautive.
 */
export class SyncEngine {
  private readonly outbox: Outbox
  private readonly media: MediaStore
  private readonly puller: Puller
  private running: Promise<SyncReport> | null = null

  constructor(private readonly options: EngineOptions) {
    this.outbox = new Outbox(options.db, options.now)
    this.media = new MediaStore(options.db)
    this.puller = new Puller(options.db, options.transport, options.now ?? (() => new Date()))
  }

  run(): Promise<SyncReport> {
    this.running ??= this.pass().finally(() => { this.running = null })
    return this.running
  }

  private async pass(): Promise<SyncReport> {
    const report: SyncReport = { pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: null }
    const scopes = this.options.scopes()

    try {
      await this.puller.dropStaleScopes(scopes)
      // Un média refusé mais encore retenté ne retient que son opération (`nextBatch`) ; un nouvel essai est programmé.
      report.retried += await this.uploadMedia()
      await this.push(report)
      await this.purgeAcknowledged()
      for (const scope of scopes) report.pulled += await this.puller.pull(scope)
      await this.puller.evictOutsideWindow()
    } catch (error) {
      if (!(error instanceof TransportError)) throw error
      report.error = error.kind
    }

    return report
  }

  /**
   * Les médias partent avant les opérations qui les citent ; une coupure
   * arrête le passage avant tout envoi d'opération. Un fichier disparu de
   * l'appareil fait rejeter sur l'appareil l'opération qui le citait. Un
   * fichier refusé tel quel (empreinte faussée en route, taille, type) est
   * retenté aux passages suivants, puis abandonné au bout de
   * `MEDIA_REFUSALS` refus. Rend le nombre de médias qui attendent un nouvel essai.
   */
  private async uploadMedia(): Promise<number> {
    let waiting = 0
    const exists = this.options.fileExists ?? (async () => true)
    for (const media of await this.media.pending()) {
      if (!(await exists(media.path))) {
        await this.media.markMissing(media.sha256)
        await this.outbox.record([{ operationId: media.operationId, result: 'rejected', code: 'media_missing', message: 'Le fichier n’est plus sur l’appareil.' }])
        continue
      }
      const opened = this.options.openMedia ? await this.options.openMedia(media.path) : { uri: media.path, release: async () => undefined }
      try {
        const { documentId } = await this.options.transport.uploadMedia({ ...media, path: opened.uri })
        await this.media.markUploaded(media.sha256, documentId)
      } catch (error) {
        if (!(error instanceof TransportError) || error.kind !== 'invalid') throw error
        if ((await this.media.markRefused(media.sha256)) < MEDIA_REFUSALS) {
          waiting++
          continue
        }
        await this.media.markMissing(media.sha256)
        await this.outbox.record([{ operationId: media.operationId, result: 'rejected', code: 'media_refused', message: 'Photo refusée par le serveur.' }])
      } finally {
        // La copie en clair ne survit jamais à l'envoi, réussi ou non ; le fichier chiffré reste jusqu'à l'accusé.
        await opened.release()
      }
    }
    return waiting
  }

  /** Les images (signature, photos) restent sur l'appareil jusqu'à l'accusé de l'opération qui les cite. */
  private async purgeAcknowledged(): Promise<void> {
    if (this.options.deleteFile === undefined) return
    for (const media of await this.media.acknowledged()) {
      try {
        await this.options.deleteFile(media.path)
        await this.media.markPurged(media.sha256)
      } catch {
        // Fichier verrouillé ou déjà parti : on réessaiera au prochain passage, la synchronisation continue.
      }
    }
  }

  private async push(report: SyncReport): Promise<void> {
    for (;;) {
      const batch = await this.outbox.nextBatch(BATCH)
      if (batch.length === 0) return

      const results = await this.send(batch)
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

  /**
   * Un lot refusé en bloc : chaque opération seule, la fautive est rejetée sur
   * l'appareil. Comme le serveur dans un lot, on s'arrête au premier `retry` :
   * le reste est retenu (`held`), sans envoi ni tentative comptée.
   */
  private async send(batch: OutgoingOperation[]): Promise<PushResult[]> {
    try {
      return await this.options.transport.push(batch)
    } catch (error) {
      if (!(error instanceof TransportError) || error.kind !== 'invalid') throw error
      if (batch.length === 1) {
        return [{ operationId: batch[0].operationId, result: 'rejected', code: 'invalid_request', message: 'Opération refusée par le serveur.' }]
      }
      const results: PushResult[] = []
      for (const operation of batch) {
        const held = results.some((result) => result.result === 'retry')
        results.push(...(held ? [{ operationId: operation.operationId, result: 'retry', code: 'held' } as const] : await this.send([operation])))
      }
      return results
    }
  }
}
