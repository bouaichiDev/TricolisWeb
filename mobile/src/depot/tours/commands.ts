import { distinctPhotos, type EntryMode, type Photo } from '@/depot/entryMode'
import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'

import { PREPARE, PREPARE_PHOTO } from './overlay'
import { FINISH } from './preparationEnd'
import type { LineView, TourView } from './types'

/**
 * Préparer un colis d'une tournée, écrit sur l'appareil : rien n'est appliqué
 * au cache, le serveur décidera. L'état envoyé comme « vu » est celui que
 * l'agent voit à l'écran :
 * - une préparation en attente → on en dépend, l'état qu'elle pose ;
 * - un conflit → l'état serveur montré, et le conflit est tranché ;
 * - sinon l'état de la ligne.
 * Refaire une préparation en conflit sans nouvelle photo rattache de nouveau
 * celle de la préparation refusée (sa photo est restée sans lien). Jusqu'à cinq
 * photos, sans doublon : une opération chacune, qui dépend de la préparation.
 */
export class TourCommands {
  private readonly outbox: Outbox
  private readonly media: MediaStore

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
  }

  async prepare(tour: TourView, line: LineView, status: string, comment: string | null, photos?: Photo | readonly Photo[], entryMode?: EntryMode): Promise<string> {
    const target = { type: 'tour', id: tour.id }
    const taken = distinctPhotos(photos)

    return this.db.transaction(async (tx) => {
      const mine = (await this.outbox.forTarget(tx, target, ['pending', 'conflict']))
        .filter((operation) => operation.type === PREPARE && operation.payload.servicePackageId === line.id)
      const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
      const conflict = mine.filter((operation) => operation.status === 'conflict').at(-1)
      const shown = (conflict?.result?.current as { preparation?: string } | undefined)?.preparation

      if (conflict && !pending) await this.outbox.resolve(tx, conflict.operationId)
      // Seulement si l'agent refait le même constat, et si la photo est encore utilisable.
      const lost = taken.length > 0 || !conflict || pending || conflict.payload.status !== status ? null
        : await tx.first<{ sha256: string }>('SELECT media.sha256 FROM media JOIN outbox ON outbox.operation_id = media.operation_id '
          + "WHERE outbox.type = ? AND outbox.status = 'rejected' AND media.status IN ('pending', 'uploaded') "
          + 'AND EXISTS (SELECT 1 FROM json_each(outbox.depends_on) WHERE value = ?)', [PREPARE_PHOTO, conflict.operationId])

      const id = await this.outbox.enqueue(tx, {
        type: PREPARE, target, dependsOn: pending ? [pending.operationId] : [],
        payload: {
          tourId: tour.id, servicePackageId: line.id, status, comment: comment?.trim() || null,
          expectedStatus: pending ? (pending.payload.status as string) : conflict ? (shown ?? null) : line.preparation,
          ...(entryMode ? { entryMode } : {}),
        },
      })

      for (const photo of taken.length > 0 ? taken : lost ? [{ sha256: lost.sha256, path: null }] : []) {
        const photoId = await this.outbox.enqueue(tx, {
          type: PREPARE_PHOTO, target, dependsOn: [id],
          payload: { tourId: tour.id, servicePackageId: line.id, mediaSha256: photo.sha256 },
        })
        if (photo.path !== null) await this.media.add(tx, { sha256: photo.sha256, path: photo.path, operationId: photoId })
        else await tx.run('UPDATE media SET operation_id = ? WHERE sha256 = ?', [photoId, photo.sha256])
      }

      return id
    })
  }

  /** Terminer la préparation au quai choisi (ou sans quai) : le statut de la tournée ne change pas, le reste à préparer est gardé. */
  finish(tour: TourView, dockId: string | null): Promise<string> {
    return this.outbox.enqueue(undefined, { type: FINISH, target: { type: 'tour', id: tour.id }, payload: { tourId: tour.id, dockId } })
  }

  /** Garder l'état du serveur : le conflit est tranché, rien n'est renvoyé. */
  async keepServerValue(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }
}
