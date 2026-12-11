import { EntityCache } from './cache'
import type { Db } from './db'
import type { Diagnostics } from './diagnostics'
import { MediaStore } from './media'
import { type MediaFiles, MediaUploader } from './mediaUploader'
import { Outbox } from './outbox'
import { Puller } from './puller'
import { applyRetention } from './retention'
import type { OutgoingOperation, PushResult, SyncTransport, TransportFailure } from './transport'
import { TransportError } from './transport'

const BATCH = 200
const STOPS_THE_PASS: TransportFailure[] = ['auth', 'revoked', 'upgrade']

export interface SyncReport {
  pushed: number
  accepted: number
  rejected: number
  conflicts: number
  retried: number
  pulled: number
  error: TransportFailure | null
}

interface Sent {
  results: PushResult[]
  /** La panne qui a interrompu la découpe d'un lot refusé : à relever une fois les réponses enregistrées. */
  failure: TransportError | null
}

interface EngineOptions extends MediaFiles {
  db: Db
  transport: SyncTransport
  /** Les périmètres à tenir à jour (`depot:<id>`, `driver`). */
  scopes: () => string[]
  now?: () => Date
  diagnostics?: Pick<Diagnostics, 'recordPass'> & Partial<Pick<Diagnostics, 'recordPurge'>>
}

/**
 * Synchronise : d'abord l'envoi (médias, puis l'outbox dans l'ordre, par lots
 * de 200), puis la réception (`Puller`), enfin l'entretien (`applyRetention`, après une
 * réception réussie).
 *
 * Un passage à la fois. Une panne réseau ou d'authentification arrête le
 * passage sans rien perdre : l'outbox reste en attente, le curseur n'avance
 * pas. Un lot refusé tel quel est renvoyé opération par opération pour isoler
 * la fautive.
 */
export class SyncEngine {
  private readonly outbox: Outbox
  private readonly media: MediaStore
  private readonly cache: EntityCache
  private readonly uploader: MediaUploader
  private readonly puller: Puller
  private readonly clock: () => Date
  private running: Promise<SyncReport> | null = null

  constructor(private readonly options: EngineOptions) {
    this.clock = options.now ?? (() => new Date())
    this.outbox = new Outbox(options.db, options.now)
    this.media = new MediaStore(options.db)
    this.cache = new EntityCache(options.db)
    this.uploader = new MediaUploader(this.media, this.outbox, options.transport, options, this.clock)
    this.puller = new Puller(options.db, options.transport, this.clock)
  }

  run(): Promise<SyncReport> {
    this.running ??= this.measured().finally(() => { this.running = null })
    return this.running
  }

  private async measured(): Promise<SyncReport> {
    const startedAt = this.clock().getTime()
    const record = (report: SyncReport | null) => this.options.diagnostics?.recordPass(report, this.clock().getTime() - startedAt).catch(() => undefined)
    try {
      const report = await this.pass()
      await record(report)
      return report
    } catch (error) {
      await record(null)
      throw error
    }
  }

  private async pass(): Promise<SyncReport> {
    const report: SyncReport = { pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: null }
    const scopes = this.options.scopes()

    try {
      await this.puller.dropStaleScopes(scopes)
      // Un média refusé mais encore retenté ne retient que son opération (`nextBatch`) ; un nouvel essai est programmé.
      report.retried += await this.uploader.uploadAll()
      await this.push(report)
      await this.uploader.purgeAcknowledged()
      await this.pullAll(scopes, report)
      if (scopes.length > 0 && report.error === null) await this.uploader.chargeUnexplained()
      await this.puller.evictOutsideWindow()
      // Le cache vient de reprendre ce que montraient les opérations accusées : les plus anciennes peuvent partir.
      if (scopes.length > 0) await this.retain()
    } catch (error) {
      if (!(error instanceof TransportError)) throw error
      report.error = error.kind
    }

    return report
  }

  private retain(): Promise<void> {
    return applyRetention({
      cache: this.cache, outbox: this.outbox, media: this.media, deleteFile: this.options.deleteFile, now: this.clock,
      record: this.options.diagnostics?.recordPurge?.bind(this.options.diagnostics),
    })
  }

  /**
   * Une panne temporaire d'un périmètre laisse avancer les autres ; elle reste
   * signalée à la fin du passage, sans entretien. Seules une décision (session,
   * accès, version) ou l'absence de réseau arrêtent : les suivants n'y pourraient rien.
   */
  private async pullAll(scopes: string[], report: SyncReport): Promise<void> {
    let failure: TransportError | null = null
    for (const scope of scopes) {
      try {
        report.pulled += await this.puller.pull(scope)
      } catch (error) {
        if (!(error instanceof TransportError) || STOPS_THE_PASS.includes(error.kind) || (error.kind === 'network' && error.reason === null)) throw error
        failure ??= error
      }
    }
    if (failure !== null) throw failure
  }

  private async push(report: SyncReport): Promise<void> {
    for (;;) {
      const batch = await this.outbox.nextBatch(BATCH)
      if (batch.length === 0) return

      const { results, failure } = await this.send(batch)
      await this.outbox.record(results)
      const answered = new Set(results.map((result) => result.operationId))
      const unanswered = batch.filter((operation) => !answered.has(operation.operationId)).length
      const retried = results.filter((result) => result.result === 'retry')
      // Le serveur n'a fait que s'arrêter sur son budget de temps : le lot a avancé, le reste repart aussitôt.
      const again = unanswered === 0 && retried.length < results.length && retried.every((result) => result.code === 'held')

      report.pushed += again ? batch.length - retried.length : batch.length
      results.forEach((result) => {
        if (result.result === 'accepted') report.accepted++
        if (result.result === 'rejected') report.rejected++
        if (result.result === 'conflict') report.conflicts++
      })
      if (!again) {
        // Sans réponse ou à réessayer : repartir à l'identique ne servirait à rien, on n'insiste pas dans ce passage.
        report.retried += retried.length + unanswered
        if (failure !== null) throw failure
        return
      }
    }
  }

  /**
   * Un lot refusé en bloc : chaque opération seule, la fautive est rejetée sur
   * l'appareil. Comme le serveur dans un lot, on s'arrête au premier `retry` :
   * le reste est retenu (`held`), sans envoi ni tentative comptée. Une panne en
   * cours de découpe (le débit du serveur, souvent) n'efface pas ce qui a déjà
   * répondu : c'est enregistré, puis la panne arrête le passage, et le suivant
   * repart de là au lieu de rejouer et de buter au même endroit.
   */
  private async send(batch: OutgoingOperation[]): Promise<Sent> {
    try {
      return { results: await this.options.transport.push(batch), failure: null }
    } catch (error) {
      if (!(error instanceof TransportError) || error.kind !== 'invalid') throw error
      if (batch.length === 1) {
        return { results: [{ operationId: batch[0].operationId, result: 'rejected', code: 'invalid_request', message: 'Opération refusée par le serveur.' }], failure: null }
      }
      return this.oneByOne(batch)
    }
  }

  private async oneByOne(batch: OutgoingOperation[]): Promise<Sent> {
    const results: PushResult[] = []
    for (const operation of batch) {
      if (results.some((result) => result.result === 'retry')) {
        results.push({ operationId: operation.operationId, result: 'retry', code: 'held' })
        continue
      }
      try {
        results.push(...(await this.send([operation])).results)
      } catch (error) {
        if (!(error instanceof TransportError)) throw error
        return { results, failure: error }
      }
    }
    return { results, failure: null }
  }
}
