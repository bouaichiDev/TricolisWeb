import type { Photo } from '@/depot/receptions/commands'
import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'

import { PREPARE, PREPARE_PHOTO } from './overlay'
import type { LineView, TourView } from './types'

/**
 * Préparer un colis d'une tournée, écrit sur l'appareil : rien n'est appliqué
 * au cache, le serveur décidera. L'état envoyé comme « vu » est celui que
 * l'agent voit à l'écran :
 * - une préparation en attente → on en dépend, l'état qu'elle pose ;
 * - un conflit → l'état serveur montré, et le conflit est tranché ;
 * - sinon l'état de la ligne.
 */
export class TourCommands {
  private readonly outbox: Outbox
  private readonly media: MediaStore

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
  }

  async prepare(tour: TourView, line: LineView, status: string, comment: string | null, photo?: Photo): Promise<string> {
    const target = { type: 'tour', id: tour.id }

    return this.db.transaction(async (tx) => {
      const mine = (await this.outbox.forTarget(tx, target, ['pending', 'conflict']))
        .filter((operation) => operation.type === PREPARE && operation.payload.servicePackageId === line.id)
      const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
      const conflict = mine.filter((operation) => operation.status === 'conflict').at(-1)
      const shown = (conflict?.result?.current as { preparation?: string } | undefined)?.preparation

      if (conflict && !pending) await this.outbox.resolve(tx, conflict.operationId)

      const id = await this.outbox.enqueue(tx, {
        type: PREPARE, target, dependsOn: pending ? [pending.operationId] : [],
        payload: {
          tourId: tour.id, servicePackageId: line.id, status, comment: comment?.trim() || null,
          expectedStatus: pending ? (pending.payload.status as string) : conflict ? (shown ?? null) : line.preparation,
        },
      })

      if (photo) {
        const photoId = await this.outbox.enqueue(tx, {
          type: PREPARE_PHOTO, target, dependsOn: [id],
          payload: { tourId: tour.id, servicePackageId: line.id, mediaSha256: photo.sha256 },
        })
        await this.media.add(tx, { sha256: photo.sha256, path: photo.path, operationId: photoId })
      }

      return id
    })
  }

  /** Garder l'état du serveur : le conflit est tranché, rien n'est renvoyé. */
  async keepServerValue(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }
}
