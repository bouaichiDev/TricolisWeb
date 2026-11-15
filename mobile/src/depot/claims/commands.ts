import { fr } from '@/i18n/fr'
import type { Db } from '@/offline/db'
import { MediaStore } from '@/offline/media'
import { Outbox } from '@/offline/outbox'
import type { Referentials } from '@/offline/transport'

import { distinctPhotos, type Photo } from '../entryMode'

export const DEPOT_CLAIM = 'depot.claim.create'

export interface DepotClaimInput {
  claimType: string
  description: string
  photos: readonly Photo[]
}

/** Les types de réclamation servis (`settings.claims.types`), les mêmes que pour le chauffeur. */
export function claimTypes(referentials: Referentials | null): { code: string; label: string }[] {
  const served = (referentials?.settings.claims as { types?: unknown } | undefined)?.types
  if (!Array.isArray(served)) return []
  return served.flatMap((entry: unknown) => {
    const type = entry as { code?: unknown; label?: unknown } | null
    return typeof type?.code === 'string' ? [{ code: type.code, label: typeof type.label === 'string' ? type.label : type.code }] : []
  })
}

/**
 * Une réclamation ouverte au dépôt sur un colis (AppIndoor D3) : une seule opération, qui porte les
 * empreintes de ses photos ; chaque média part avant elle. Le serveur déduit client et commande du colis.
 */
export class DepotClaimCommands {
  private readonly outbox: Outbox
  private readonly media: MediaStore

  constructor(private readonly db: Db) {
    this.outbox = new Outbox(db)
    this.media = new MediaStore(db)
  }

  async create(depotId: string, packageId: string, input: DepotClaimInput): Promise<string> {
    if (input.description.trim().length < 3) throw new Error(fr.depotRefusal.claim.descriptionRequired)
    const photos = distinctPhotos(input.photos)

    return this.db.transaction(async (tx) => {
      const id = await this.outbox.enqueue(tx, {
        type: DEPOT_CLAIM, target: { type: 'package', id: packageId },
        payload: { depotId, packageId, claimType: input.claimType, description: input.description.trim(), photoSha256s: photos.map((photo) => photo.sha256) },
      })
      for (const photo of photos) await this.media.add(tx, { sha256: photo.sha256, path: photo.path, operationId: id })
      return id
    })
  }
}
