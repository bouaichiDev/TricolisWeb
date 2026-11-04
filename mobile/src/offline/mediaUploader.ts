import { MEDIA_PASS_BUDGET_MS, mediaRetryDelay } from './mediaBackoff'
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
  /** La gigue du délai de reprise ; une valeur fixe dans les tests. */
  random?: () => number
}

const UNREADABLE = 'Ce fichier n’est plus lisible sur l’appareil : il est conservé, signalez-le à votre responsable.'
const UNSENT = 'Une photo de ce geste ne passe pas : elle reste sur l’appareil et sera renvoyée.'
const KEY_LOST = 'La clé de chiffrement de cet appareil a disparu : ce fichier est conservé mais illisible, signalez-le à votre responsable.'

/** Rien à reprocher au fichier : réseau absent, ou débit du serveur. On laisse les médias pour ce passage, sans rien compter. */
const notTheFile = (error: TransportError) => (error.kind === 'network' && error.reason !== 'timeout') || error.reason === 'rate_limited'

/**
 * L'envoi des médias, avant les opérations qui les citent. Un fichier disparu ou
 * illisible ne fait rejeter que l'opération qui le cite — le fichier reste, le reste
 * de la file continue. Un fichier refusé tel quel (empreinte faussée en route, taille,
 * type) est retenté aux passages suivants, puis abandonné au bout de `MEDIA_REFUSALS` refus.
 *
 * Une panne qui peut venir du fichier (5xx, pare-feu, délai dépassé, imprévu) lui donne un
 * délai durable (`mediaBackoff`) et compte contre son opération, seule retenue : elle finit
 * visible « à traiter » (`MEDIA_ISSUE_AFTER`) et abandonnée seulement après des jours
 * (`Outbox.record`), le fichier restant sur l'appareil. Une décision (session, accès,
 * version, périmètre) arrête le passage ; un passage ne s'attarde pas sur les médias au-delà
 * de `MEDIA_PASS_BUDGET_MS`, les opérations et la réception ont toujours leur tour.
 */
export class MediaUploader {
  private unexplained: PendingMedia | null = null

  constructor(
    private readonly media: MediaStore,
    private readonly outbox: Outbox,
    private readonly transport: SyncTransport,
    private readonly files: MediaFiles,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  /**
   * Le serveur a répondu à tout le reste du passage alors que ce média échouait pour « le réseau » : ce n'est donc pas le
   * réseau, et il doit finir visible « à traiter » au lieu d'être retenté sans fin, en silence. Compté sans délai : ce peut
   * n'être qu'une coupure d'un instant, le passage suivant le retente aussitôt.
   */
  async chargeUnexplained(): Promise<void> {
    if (this.unexplained !== null) await this.failed(this.unexplained, false)
    this.unexplained = null
  }

  /** Rend le nombre de médias tentés sans succès ou laissés pour le passage suivant ; ceux dont l'heure n'est pas venue n'y comptent pas. */
  async uploadAll(): Promise<number> {
    this.unexplained = null
    let waiting = 0
    let failuresInARow = 0
    const startedAt = this.clock().getTime()
    const parked = await this.outbox.parked()
    const rejected = new Set<string>()
    const reject = async (media: PendingMedia, code: string, message: string) => {
      await this.media.markMissing(media.sha256)
      await this.outbox.record([{ operationId: media.operationId, result: 'rejected', code, message }])
      rejected.add(media.operationId)
    }
    const due = (await this.media.due(this.clock())).filter((media) => !parked.has(media.operationId))

    for (const [index, media] of due.entries()) {
      if (rejected.has(media.operationId)) continue
      if (this.clock().getTime() - startedAt >= MEDIA_PASS_BUDGET_MS) return waiting + due.length - index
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
          // Imprévu sur ce fichier seul : il retentera à son heure, les autres continuent.
          await this.failed(media)
          waiting++
          continue
        }
        if (notTheFile(error)) {
          this.unexplained = error.kind === 'network' ? media : null
          return waiting + 1
        }
        if (error.kind === 'server' || error.kind === 'network') {
          await this.failed(media)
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

  private async failed(media: PendingMedia, delayed = true): Promise<void> {
    await this.media.markFailed(media.sha256, (failures) => new Date(this.clock().getTime() + (delayed ? mediaRetryDelay(failures, this.files.random) : 0)))
    await this.outbox.record([{ operationId: media.operationId, result: 'retry', code: MEDIA_FAILED, message: UNSENT }])
  }
}
