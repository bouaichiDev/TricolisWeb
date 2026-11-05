import type { LineView } from '@/depot/tours/types'
import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'

import type { Photo } from '@/depot/receptions/commands'

import { COLLECT } from './collection'
import { ARRIVE, CLAIM, CLOSE, COMPLETE, DELIVER, END, PROOF, SKIP, START } from './overlay'
import type { ClaimInput, ItemResult, ProofInput, ServiceView, StopView } from './types'

const clean = (item: ItemResult): ItemResult => ({ ...item, reason: item.reason?.trim() || null })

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
      // Une réclamation n'est pas un préalable : refusée ou en attente de sa photo, elle ne retient pas la fin de l'arrêt.
      const before = (await this.outbox.forTarget(tx, target, ['pending'])).filter((operation) => operation.payload.stopId === stop.id && operation.type !== CLAIM)
      return this.outbox.enqueue(tx, { type, target, dependsOn: before.map((operation) => operation.operationId), payload: { tourId: stop.tourId, ...payload } })
    })
  }

  /** Livré, refusé, non livré : un code du référentiel parmi ceux servis. Un conflit précédent sur ce colis est tranché par ce nouveau geste. */
  deliver(stop: StopView, line: LineView, status: string, reason: string | null): Promise<string> {
    return this.db.transaction(async (tx) => {
      if (line.local?.kind === 'conflict') await this.outbox.resolve(tx, line.local.operationId)
      return this.outbox.enqueue(tx, {
        type: DELIVER, target: { type: 'tour', id: stop.tourId },
        payload: { tourId: stop.tourId, stopId: stop.id, servicePackageId: line.id, status, reason: reason?.trim() || null },
      })
    })
  }

  /** Commencer une prestation : écrit durablement avant que l'écran le montre. Un second appui ne recommence pas : le premier début reste le bon. */
  async startService(stop: StopView, service: ServiceView): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      const known = (await this.outbox.forTarget(tx, { type: 'tour', id: stop.tourId }, ['pending', 'accepted'])).find((operation) => operation.type === START && operation.payload.orderServiceId === service.id)
      if (known) return known.operationId
      return this.outbox.enqueue(tx, { type: START, target: { type: 'tour', id: stop.tourId }, payload: { tourId: stop.tourId, stopId: stop.id, orderServiceId: service.id } })
    })
  }

  /**
   * Terminer une prestation, avec le compte rendu article par article et ses photos (envoyées avant elle). Une fin déjà écrite, en attente ou
   * acceptée, n'est pas réécrite : une seconde validation (double appui, feuille rouverte après une fermeture) rend la première.
   */
  async endService(stop: StopView, service: ServiceView, items: ItemResult[], photos: Photo[] = []): Promise<string> {
    const known = (await this.outbox.forTarget(undefined, { type: 'tour', id: stop.tourId }, ['pending', 'accepted'])).find((operation) => operation.type === END && operation.payload.orderServiceId === service.id)
    if (known) return known.operationId
    return this.withMedia(stop.tourId, END, { stopId: stop.id, orderServiceId: service.id, items: items.map(clean), photoSha256s: photos.map((file) => file.sha256) }, photos)
  }

  /** Déclarer un encaissement : provisoire jusqu'à la validation du back-office. Le serveur refuse aussi ce qui dépasse le restant. */
  declareCollection(stop: StopView, service: ServiceView, input: { amount: number; method: string; reference: string | null }): Promise<string> {
    return this.enqueue(stop.tourId, COLLECT, { stopId: stop.id, orderServiceId: service.id, amount: input.amount, method: input.method, reference: input.reference })
  }

  /** Une réclamation sur le service (et l'article ou le colis concerné), photos comprises. */
  async claim(stop: StopView, service: ServiceView, input: ClaimInput): Promise<string> {
    if (input.description.trim() === '') throw new Error('Décrivez le problème : la description est obligatoire.')
    return this.withMedia(stop.tourId, CLAIM, {
      stopId: stop.id, orderServiceId: service.id, claimType: input.claimType, description: input.description.trim(),
      orderLineId: input.orderLineId ?? null, servicePackageId: input.servicePackageId ?? null, photoSha256s: input.photos.map((file) => file.sha256),
    }, input.photos)
  }

  private withMedia(tourId: string, type: string, payload: Record<string, unknown>, files: Photo[]): Promise<string> {
    return this.db.transaction(async (tx) => {
      const id = await this.outbox.enqueue(tx, { type, target: { type: 'tour', id: tourId }, payload: { tourId, ...payload } })
      for (const file of files) await this.media.add(tx, { sha256: file.sha256, path: file.path, operationId: id })
      return id
    })
  }

  /** Après son début et sa fin encore en attente, retenue par une photo peut-être : l'ordre seul, le serveur juge du résultat. */
  closeService(stop: StopView, service: ServiceView, status: string, reason: string | null): Promise<string> {
    const target = { type: 'tour', id: stop.tourId }
    return this.db.transaction(async (tx) => {
      const before = (await this.outbox.forTarget(tx, target, ['pending'])).filter((operation) => [START, END].includes(operation.type) && operation.payload.orderServiceId === service.id)
      return this.outbox.enqueue(tx, {
        type: CLOSE, target, waitsFor: before.map((operation) => operation.operationId),
        payload: { tourId: stop.tourId, stopId: stop.id, orderServiceId: service.id, status, reason: reason?.trim() || null },
      })
    })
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
