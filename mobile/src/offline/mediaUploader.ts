import { MediaKeyLost, MediaTemporarilyUnavailable } from './mediaErrors'
import { MediaStore, type PendingMedia } from './media'
import type { Outbox } from './outbox'
import { MEDIA_FAILED } from './outboxHolds'
import type { SyncTransport } from './transport'
import { TransportError } from './transport'

/** Refus d'un même média par le serveur avant de l'abandonner. */
const MEDIA_REFUSALS = 3
/** Échecs de suite (hors réseau) dans un passage avant de laisser les médias : le serveur ou un intermédiaire est en cause. */
const MEDIA_FAILURES_IN_A_ROW = 3

export interface MediaFiles {
  /** Le fichier d'un média est-il encore sur l'appareil ? */
  fileExists?: (path: string) => Promise<boolean>
  /** Efface un fichier de l'appareil (images d'une opération accusée). */
  deleteFile?: (path: string) => Promise<void>
  /** Ouvre un média chiffré pour l'envoi : une copie en clair temporaire, effacée par `release`. */
  openMedia?: (path: string) => Promise<{ uri: string; release: () => Promise<void>; size?: number }>
}

const UNREADABLE = 'Ce fichier n’est plus lisible sur l’appareil : il est conservé, signalez-le à votre responsable.'
const UNSENT = 'Une photo de ce geste ne passe pas : elle reste sur l’appareil et sera renvoyée.'
const KEY_LOST = 'La clé de chiffrement de cet appareil a disparu : ce fichier est conservé mais illisible, signalez-le à votre responsable.'

/**
 * L'envoi des médias, avant les opérations qui les citent. Un fichier disparu ou
 * illisible ne fait rejeter que l'opération qui le cite — le fichier reste, le reste
 * de la file continue. Un fichier refusé tel quel (empreinte faussée en route, taille,
 * type) est retenté aux passages suivants, puis abandonné au bout de `MEDIA_REFUSALS` refus.
 *
 * Une panne pendant l'envoi ne retient que l'opération qui attend ce fichier : les autres
 * partent et la réception a lieu. Le réseau : on laisse les médias pour ce passage, sans rien
 * compter contre l'opération. Un refus du serveur ou d'un intermédiaire (5xx, pare-feu, 429) : compté
 * contre l'opération, qui finit à l'écart et visible « à traiter », comme tout refus temporaire.
 * Seule une décision (session, accès, version, périmètre) arrête le passage.
 */
export class MediaUploader {
  constructor(private readonly media: MediaStore, private readonly outbox: Outbox, private readonly transport: SyncTransport, private readonly files: MediaFiles) {}

  /** Rend le nombre de médias qui attendent un nouvel essai. */
  async uploadAll(): Promise<number> {
    let waiting = 0
    let failuresInARow = 0
    const parked = await this.outbox.parked()
    const rejected = new Set<string>()
    const reject = async (media: PendingMedia, code: string, message: string) => {
      await this.media.markMissing(media.sha256)
      await this.outbox.record([{ operationId: media.operationId, result: 'rejected', code, message }])
      rejected.add(media.operationId)
    }

    for (const media of await this.media.pending()) {
      if (rejected.has(media.operationId) || parked.has(media.operationId)) continue
      let opened: Awaited<ReturnType<NonNullable<MediaFiles['openMedia']>>>
      try {
        if (!(await (this.files.fileExists ?? (async () => true))(media.path))) {
          await reject(media, 'media_missing', 'Le fichier n’est plus sur l’appareil.')
          continue
        }
        opened = this.files.openMedia ? await this.files.openMedia(media.path) : { uri: media.path, release: async () => undefined }
      } catch (error) {
        if (error instanceof MediaTemporarilyUnavailable) waiting++
        else await reject(media, 'media_unreadable', error instanceof MediaKeyLost ? KEY_LOST : UNREADABLE)
        continue
      }

      try {
        const { documentId } = await this.transport.uploadMedia({ ...media, path: opened.uri, size: opened.size })
        await this.media.markUploaded(media.sha256, documentId)
        failuresInARow = 0
      } catch (error) {
        if (!(error instanceof TransportError)) {
          // Imprévu sur ce fichier seul : il retentera, les autres continuent.
          waiting++
          continue
        }
        if (error.kind === 'network') return waiting + 1
        if (error.kind === 'server') {
          await this.outbox.record([{ operationId: media.operationId, result: 'retry', code: MEDIA_FAILED, message: UNSENT }])
          waiting++
          if (++failuresInARow >= MEDIA_FAILURES_IN_A_ROW) return waiting
          continue
        }
        if (error.kind !== 'invalid') throw error
        if ((await this.media.markRefused(media.sha256)) < MEDIA_REFUSALS) {
          waiting++
          continue
        }
        await reject(media, 'media_refused', 'Photo refusée par le serveur.')
      } finally {
        // La copie en clair ne survit jamais à l'envoi, réussi ou non ; le fichier chiffré reste jusqu'à l'accusé.
        await opened.release().catch(() => undefined)
      }
    }
    return waiting
  }

  /** Les images (signature, photos) restent sur l'appareil jusqu'à l'accusé de l'opération qui les cite. */
  async purgeAcknowledged(): Promise<void> {
    if (this.files.deleteFile === undefined) return
    for (const media of await this.media.acknowledged()) {
      try {
        await this.files.deleteFile(media.path)
        await this.media.markPurged(media.sha256)
      } catch {
        // Fichier verrouillé ou déjà parti : on réessaiera au prochain passage, la synchronisation continue.
      }
    }
  }
}
