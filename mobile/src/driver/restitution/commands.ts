import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { Outbox, type TargetOperation } from '@/offline/outbox'

import { MAX_PHOTOS } from '../returns/commands'

import type { RestitutionInput, RestitutionLine, RestitutionRow, RestitutionView } from './types'

export const RESTITUTE = 'tour.package.restitute'

/** Une opération d'un cycle précédent ne dit rien d'un colis rechargé depuis, quelle qu'ait été sa réponse. */
export function ofThisLoad(operation: TargetOperation, row: Pick<RestitutionRow, 'loadedAt'>): boolean {
  if (operation.status === 'pending' || !row.loadedAt) return true
  return Date.parse(operation.occurredAt) >= Date.parse(row.loadedAt)
}

/**
 * Rendre un colis resté dans le camion, écrit sur l'appareil : état constaté,
 * motif, photos envoyées avant lui et gardées jusqu'à l'accusé. Rien n'est appliqué au
 * cache : le serveur revérifie tout (son chargement, l'état du colis), le dépôt confirmera.
 * N'ouvre ni la tournée, ni aucune livraison.
 */
export class RestitutionCommands {
  private readonly outbox: Outbox
  private readonly media: MediaStore

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
  }

  /** Déjà restitué sur l'appareil (double appui) ou accusé pour ce chargement : l'opération existante est rendue, sans doublon. */
  async restitute({ codes }: RestitutionView, line: RestitutionLine, input: RestitutionInput): Promise<string> {
    const condition = codes.conditions.find((entry) => entry.code === input.condition)
    const reason = input.reason?.trim() || null
    if (condition === undefined) throw new Error('Choisissez l’état du colis.')
    if (condition.requiresReason && reason === null) throw new Error(`Précisez le motif : il est obligatoire pour « ${condition.label} ».`)
    if (input.photos.length > MAX_PHOTOS) throw new Error(`${MAX_PHOTOS} photos au plus.`)

    return this.db.transaction(async (tx) => {
      const mine = (await this.outbox.ofTypes(tx, [RESTITUTE], ['pending', 'accepted', 'conflict']))
        .filter((operation) => operation.payload.servicePackageId === line.servicePackageId && ofThisLoad(operation, line))
      const done = mine.findLast((operation) => operation.status === 'pending' || operation.status === 'accepted')
      if (done) return done.operationId

      // Une restitution en conflit est tranchée par cette nouvelle restitution.
      for (const conflict of mine) await this.outbox.resolve(tx, conflict.operationId)
      const id = await this.outbox.enqueue(tx, {
        type: RESTITUTE, target: { type: 'tour', id: line.tourId },
        payload: { tourId: line.tourId, servicePackageId: line.servicePackageId, condition: condition.code, reason, photoSha256s: input.photos.map((file) => file.sha256) },
      })
      for (const file of input.photos) await this.media.add(tx, { sha256: file.sha256, path: file.path, operationId: id })
      return id
    })
  }
}
