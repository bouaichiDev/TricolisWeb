import type { Db } from '@/offline/db'
import { newUlid } from '@/offline/ids'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'

import { distinctPhotos, type Photo } from '../entryMode'

export const PROVISIONAL = 'package.provisional.create'

/** Ce que le magasinier sait du colis sans fiche ; le motif est obligatoire, le reste si connu. */
export interface ProvisionalInput {
  receptionId?: string | null
  externalCode?: string | null
  description?: string | null
  weight?: number | null
  length?: number | null
  width?: number | null
  height?: number | null
  condition: 'intact' | 'damaged'
  reason: string
  locationId?: string | null
  photos?: readonly Photo[]
}

/** `TRC-P-` et les 8 derniers caractères de l'identifiant, comme le serveur (`ProvisionalPackage::barcodeFor`). */
export const provisionalBarcode = (id: string) => `TRC-P-${id.slice(-8).toUpperCase()}`

/**
 * Enregistrer un colis sans fiche sur l'appareil (objectif 3) : l'identification Tricolis est connue tout de suite,
 * l'étiquette peut s'imprimer avant la synchronisation ; les photos partent avant l'opération. Ce n'est pas un colis :
 * le rapprochement se fait au back-office.
 */
export class ProvisionalCommands {
  private readonly outbox: Outbox
  private readonly media: MediaStore

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
  }

  async create(depotId: string, input: ProvisionalInput): Promise<{ id: string; barcode: string }> {
    if (input.reason.trim().length < 3) throw new Error('Indiquez pourquoi ce colis est créé (3 caractères au moins).')
    const id = newUlid()
    const photos = distinctPhotos(input.photos)
    const text = (value: string | null | undefined) => (value ?? '').trim() || null
    await this.db.transaction(async (tx) => {
      const operationId = await this.outbox.enqueue(tx, {
        type: PROVISIONAL, target: { type: 'provisional_package', id },
        payload: {
          provisionalId: id, depotId, receptionId: input.receptionId ?? null, externalCode: text(input.externalCode), description: text(input.description),
          weight: input.weight ?? null, length: input.length ?? null, width: input.width ?? null, height: input.height ?? null,
          condition: input.condition, reason: input.reason.trim(), locationId: input.locationId ?? null, photoSha256s: photos.map((photo) => photo.sha256),
        },
      })
      for (const photo of photos) await this.media.add(tx, { sha256: photo.sha256, path: photo.path, operationId })
    })
    return { id, barcode: provisionalBarcode(id) }
  }

  /** Les colis sans fiche enregistrés sur cet appareil, avec leur état d'envoi (accepté, refusé, en attente). */
  async recent(depotId: string): Promise<{ id: string; barcode: string; status: string; message: string | null; externalCode: string | null }[]> {
    const operations = await this.outbox.ofTypes(undefined, [PROVISIONAL], ['pending', 'accepted', 'rejected', 'conflict'])
    return operations.filter((entry) => entry.payload.depotId === depotId).reverse().map((entry) => ({
      id: String(entry.payload.provisionalId), barcode: provisionalBarcode(String(entry.payload.provisionalId)), status: entry.status,
      message: entry.result?.message ?? null, externalCode: typeof entry.payload.externalCode === 'string' ? entry.payload.externalCode : null,
    }))
  }
}
