import type { EntityCache } from './cache'
import type { MediaStore } from './media'
import type { Outbox } from './outbox'
import type { Referentials } from './transport'

const DAY = 86_400_000

/** Des durées d'exploitation par défaut, adaptables au serveur : pas des obligations légales. */
export const DEFAULT_RETENTION = { acceptedDays: 7, resolvedFilesDays: 30 }

const days = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback)

/** `settings.retention`, servi dans les référentiels ; une valeur absente ou invalide garde son défaut. */
export function retentionOf(referentials: Referentials | null) {
  const served = (referentials?.settings.retention ?? {}) as Record<string, unknown>
  return { acceptedDays: days(served.acceptedDays, DEFAULT_RETENTION.acceptedDays), resolvedFilesDays: days(served.resolvedFilesDays, DEFAULT_RETENTION.resolvedFilesDays) }
}

interface RetentionDeps {
  cache: Pick<EntityCache, 'referential'>
  outbox: Pick<Outbox, 'purgeAccepted'>
  media: Pick<MediaStore, 'resolvedBefore' | 'markPurged'>
  deleteFile?: (path: string) => Promise<void>
  now: () => Date
  /** Le compteur de diagnostic : des nombres, rien d'autre. */
  record?: (operations: number, files: number) => Promise<void>
}

/**
 * Le ménage de l'appareil, après une réception réussie : le cache a alors repris ce
 * que montraient les opérations accusées. Partent seulement les opérations acceptées
 * et les fichiers d'une opération tranchée. Jamais rien de `pending`, `conflict` ou
 * `rejected` : ni l'opération, ni ses fichiers.
 */
export async function applyRetention({ cache, outbox, media, deleteFile, now, record }: RetentionDeps): Promise<void> {
  const retention = retentionOf(await cache.referential())
  const operations = await outbox.purgeAccepted(retention.acceptedDays)
  let files = 0

  if (deleteFile !== undefined) {
    for (const file of await media.resolvedBefore(new Date(now().getTime() - retention.resolvedFilesDays * DAY))) {
      try {
        await deleteFile(file.path)
        await media.markPurged(file.sha256)
        files++
      } catch {
        // Fichier verrouillé : on réessaiera au prochain passage, la synchronisation continue.
      }
    }
  }
  if (operations > 0 || files > 0) await record?.(operations, files).catch(() => undefined)
}
