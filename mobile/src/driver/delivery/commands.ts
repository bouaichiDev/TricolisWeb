import type { LineView } from '@/depot/tours/types'
import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'

import { ARRIVE, CLOSE, COMPLETE, DELIVER, END, PROOF, SKIP, START } from './overlay'
import type { ProofInput, ServiceView, StopView } from './types'

/**
 * Ce que le chauffeur fait à l'arrêt, écrit sur l'appareil puis envoyé dans
 * l'ordre : arrivée, livraisons, prestations, preuve, départ. Rien n'est
 * appliqué au cache, le serveur décidera ; les médias de la preuve (signature,
 * photos) partent avant elle et restent sur l'appareil jusqu'à l'accusé.
 */
export class DeliveryCommands {
  private readonly outbox: Outbox
  private readonly media: MediaStore

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
  }

  arrive(stop: StopView): Promise<string> {
    return this.enqueue(stop.tourId, ARRIVE, { stopId: stop.id })
  }

  /** Terminer l'arrêt : après tout ce qui y a été saisi (livraisons, prestations, preuve), dont il dépend. */
  complete(stop: StopView): Promise<string> {
    return this.closing(stop, COMPLETE, { stopId: stop.id })
  }

  skip(stop: StopView, reason: string): Promise<string> {
    return this.closing(stop, SKIP, { stopId: stop.id, reason: reason.trim() })
  }

  private closing(stop: StopView, type: string, payload: Record<string, unknown>): Promise<string> {
    const target = { type: 'tour', id: stop.tourId }
    return this.db.transaction(async (tx) => {
      const before = (await this.outbox.forTarget(tx, target, ['pending'])).filter((operation) => operation.payload.stopId === stop.id)
      return this.outbox.enqueue(tx, { type, target, dependsOn: before.map((operation) => operation.operationId), payload: { tourId: stop.tourId, ...payload } })
    })
  }

  /** Livré, refusé, non livré : un code du référentiel parmi ceux servis. */
  deliver(stop: StopView, line: LineView, status: string, reason: string | null): Promise<string> {
    return this.enqueue(stop.tourId, DELIVER, { stopId: stop.id, servicePackageId: line.id, status, reason: reason?.trim() || null })
  }

  startService(stop: StopView, service: ServiceView): Promise<string> {
    return this.enqueue(stop.tourId, START, { stopId: stop.id, orderServiceId: service.id })
  }

  endService(stop: StopView, service: ServiceView, quantityDone: number | null, reason: string | null): Promise<string> {
    return this.enqueue(stop.tourId, END, { stopId: stop.id, orderServiceId: service.id, quantityDone, reason: reason?.trim() || null })
  }

  closeService(stop: StopView, service: ServiceView, status: string, reason: string | null): Promise<string> {
    return this.enqueue(stop.tourId, CLOSE, { stopId: stop.id, orderServiceId: service.id, status, reason: reason?.trim() || null })
  }

  /** La preuve et ses médias, dans une transaction ; l'opération attend l'envoi de chaque média. */
  async proof(stop: StopView, service: ServiceView, input: ProofInput): Promise<string> {
    if (input.signature === undefined && (input.noSignatureReason ?? '').trim() === '') throw new Error('Sans signature, indiquez le motif.')
    if (input.signature !== undefined && !input.signerInformed) throw new Error('Informez le signataire avant de faire signer.')

    return this.db.transaction(async (tx) => {
      const id = await this.outbox.enqueue(tx, {
        type: PROOF, target: { type: 'tour', id: stop.tourId },
        payload: {
          stopId: stop.id, tourId: stop.tourId, orderServiceId: service.id, recipientName: input.recipientName.trim(),
          signerInformed: input.signerInformed, signatureSha256: input.signature?.sha256 ?? null,
          noSignatureReason: input.signature ? null : input.noSignatureReason?.trim() ?? null,
          photoSha256s: input.photos.map((photo) => photo.sha256), remark: input.remark?.trim() || null,
        },
      })
      for (const file of [...(input.signature ? [input.signature] : []), ...input.photos]) {
        await this.media.add(tx, { sha256: file.sha256, path: file.path, operationId: id })
      }
      return id
    })
  }

  private enqueue(tourId: string, type: string, payload: Record<string, unknown>): Promise<string> {
    return this.outbox.enqueue(undefined, { type, target: { type: 'tour', id: tourId }, payload: { tourId, ...payload } })
  }
}
