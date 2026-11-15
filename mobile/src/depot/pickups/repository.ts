import { EntityCache } from '@/offline/cache'
import { matchesCode } from '@/offline/codes'
import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { newUlid } from '@/offline/ids'
import { Outbox, type TargetOperation } from '@/offline/outbox'

import { type HandoverInput, PICKUP_HANDOVER, type PickupRow, type PickupView } from './types'

const scope = (depotId: string) => `depot:${depotId}`
const norm = (value: string | null | undefined) => (value ?? '').trim().toLowerCase()

/**
 * Le retrait vu par l'agent : les colis cités par une remise en attente sont montrés remis ; la dernière remise refusée
 * est dite, avec son motif. Rien n'est écrit dans le cache : le serveur décide.
 */
export function overlayPickup(row: PickupRow, operations: readonly TargetOperation[]): PickupView {
  const mine = operations.filter((operation) => operation.payload.orderServiceId === row.id)
  const pending = mine.filter((operation) => operation.status === 'pending')
  const handed = new Set(pending.flatMap((operation) => (Array.isArray(operation.payload.handed) ? operation.payload.handed.map(String) : [])))
  const packages = row.packages.map((pkg) => (handed.has(pkg.servicePackageId) ? { ...pkg, handedOver: true } : pkg))
  const refused = mine.filter((operation) => operation.status === 'rejected' || operation.status === 'conflict').at(-1)

  return {
    ...row, packages, waiting: pending.length > 0,
    problem: refused ? { operationId: refused.operationId, message: refused.result?.message ?? null } : null,
    remaining: packages.filter((pkg) => !pkg.handedOver),
  }
}

/** Les retraits attendus du dépôt, lus sur l'appareil, et leur remise (hors ligne, preuve et médias compris). */
export class PickupRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox
  private readonly media: MediaStore

  constructor(private readonly db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
  }

  async list(depotId: string): Promise<PickupView[]> {
    const operations = await this.outbox.ofTypes(undefined, [PICKUP_HANDOVER], ['pending', 'rejected', 'conflict'])
    const rows = await this.cache.inScope<PickupRow>('depot_pickup', scope(depotId))
    return rows.map((row) => overlayPickup(row, operations)).sort((a, b) => (a.orderNumber ?? '').localeCompare(b.orderNumber ?? ''))
  }

  async detail(depotId: string, id: string): Promise<PickupView | null> {
    return (await this.list(depotId)).find((pickup) => pickup.id === id) ?? null
  }

  /** Le retrait d'un numéro de commande (ou référence client), ou d'un colis scanné (référence ou code associé). */
  async find(depotId: string, code: string): Promise<PickupView | null> {
    const wanted = norm(code)
    if (wanted === '') return null
    return (await this.list(depotId)).find((pickup) => norm(pickup.orderNumber) === wanted || norm(pickup.externalReference) === wanted
      || pickup.packages.some((pkg) => matchesCode(pkg, code))) ?? null
  }

  /** La remise et ses médias, dans une transaction : l'opération attend l'envoi de la signature et des photos. */
  async handOver(depotId: string, pickup: PickupView, input: HandoverInput): Promise<string> {
    if (input.recipientName.trim().length < 2) throw new Error('Nom du bénéficiaire obligatoire.')
    if (input.handed.length === 0) throw new Error('Scannez au moins un colis remis.')
    if (input.handed.length < pickup.remaining.length && (input.missingReason ?? '').trim() === '') throw new Error('Des colis manquent : précisez le motif.')
    const last4 = input.identityLast4?.trim() ?? ''
    if (input.identityType !== null && !/^[A-Za-z0-9]{1,4}$/.test(last4)) throw new Error('Indiquez au plus les 4 derniers caractères de la pièce.')
    const pickupId = newUlid()

    return this.db.transaction(async (tx) => {
      const id = await this.outbox.enqueue(tx, {
        type: PICKUP_HANDOVER, target: { type: 'depot_pickup', id: pickupId },
        payload: {
          pickupId, depotId, orderServiceId: pickup.id, recipientName: input.recipientName.trim(), recipientRole: input.recipientRole,
          identityType: input.identityType, identityLast4: input.identityType === null ? null : last4, handed: input.handed,
          missingReason: input.handed.length < pickup.remaining.length ? input.missingReason?.trim() ?? null : null,
          signatureSha256: input.signature.sha256, photoSha256s: input.photos.map((photo) => photo.sha256), remark: input.remark?.trim() || null,
        },
      })
      for (const file of [input.signature, ...input.photos]) await this.media.add(tx, { sha256: file.sha256, path: file.path, operationId: id })
      return id
    })
  }

  /** Écarter une remise refusée : le retrait reste attendu, l'agent recommence. */
  async dismiss(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }
}
