import { fr } from '@/i18n/fr'
import { DiskFull, MediaKeyLost, MediaTooLarge } from '@/offline/mediaErrors'

const FULL = /ENOSPC|no space|disk is full|SQLITE_FULL|database or disk is full/i

/** Pourquoi une écriture sur l'appareil a échoué, dit clairement : disque plein, fichier trop lourd, clé perdue. */
export function storageMessage(error: unknown): string {
  if (error instanceof DiskFull || FULL.test(String(error))) return fr.storage.full
  if (error instanceof MediaTooLarge) return fr.storage.tooLarge
  if (error instanceof MediaKeyLost) return fr.storage.keyLost
  return fr.storage.failed
}

/** Le message d'un échec de saisie : une règle métier garde le sien, un disque plein se dit clairement, jamais en texte technique. */
export function failureMessage(failure: unknown): string {
  if (!(failure instanceof Error) || failure instanceof DiskFull || failure instanceof MediaTooLarge || failure instanceof MediaKeyLost || FULL.test(failure.message)) return storageMessage(failure)
  return failure.message
}
