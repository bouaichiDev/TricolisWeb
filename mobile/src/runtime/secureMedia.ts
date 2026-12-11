import { CryptoDigestAlgorithm, digest, getRandomBytes } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import * as SecureStore from 'expo-secure-store'

import type { Db } from '@/offline/db'
import { sweepOrphans } from '@/offline/orphans'
import { type FileSystem, SecureFiles } from '@/offline/secureFiles'
import { MediaVault } from '@/offline/vault'

/**
 * Le coffre des preuves sur le téléphone : clé dans le Keychain (iOS) /
 * Keystore (Android) via `expo-secure-store`, accessible après le premier
 * déverrouillage (la synchronisation reprend en arrière-plan) et jamais
 * sauvegardée hors de l'appareil ; fichiers chiffrés dans le dossier privé de
 * l'application, copies en clair d'envoi dans son cache.
 */
const KEY = 'media.vault.key'
const OPTIONS: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }

const files: FileSystem = {
  read: async (path) => new File(path).bytes(),
  write: async (path, bytes) => {
    const file = new File(path)
    file.create({ intermediates: true, overwrite: true })
    await file.write(bytes)
  },
  move: async (from, to) => {
    await new File(from).move(new File(to), { overwrite: true })
  },
  remove: async (path) => {
    const file = new File(path)
    if (file.exists) file.delete()
  },
  exists: async (path) => new File(path).exists,
  list: async (directory) => {
    const folder = new Directory(directory)
    if (!folder.exists) return []
    return folder.list().filter((entry) => entry instanceof File).map((file) => ({ path: file.uri, modifiedAt: (file as File).modificationTime }))
  },
}

function folder(parent: Directory | string, name: string): string {
  const directory = new Directory(parent, name)
  if (!directory.exists) directory.create({ intermediates: true })
  return directory.uri.replace(/\/$/, '')
}

const hex = async (bytes: Uint8Array) =>
  Array.from(new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, bytes as Uint8Array<ArrayBuffer>)), (byte) => byte.toString(16).padStart(2, '0')).join('')

const dirs = () => ({ media: folder(Paths.document, 'media'), temp: folder(Paths.cache, 'upload') })

let coffer: MediaVault | null = null
let vault: SecureFiles | null = null

function mediaVault(): MediaVault {
  coffer ??= new MediaVault(
    { get: () => SecureStore.getItemAsync(KEY, OPTIONS), set: (value) => SecureStore.setItemAsync(KEY, value, OPTIONS) },
    getRandomBytes,
    async () => (await files.list(dirs().media)).some((file) => file.path.endsWith('.enc')),
  )
  return coffer
}

export function secureMedia(): SecureFiles {
  vault ??= new SecureFiles(files, mediaVault(), hex, dirs())
  return vault
}

/** Un média pour l'envoi : déchiffré le temps de l'envoi ; un ancien média non chiffré part tel quel. */
export async function openMedia(path: string): Promise<{ uri: string; release: () => Promise<void>; size?: number }> {
  return path.endsWith('.enc') ? secureMedia().open(path) : { uri: secureMedia().current(path), release: async () => undefined }
}

/** La pièce d'un média dans le formulaire d'envoi : le fichier lui-même, dont le `fetch` d'Expo lit les octets. */
export const mediaFilePart = (uri: string) => new File(uri)

/** La clé du coffre : perdue ? L'agent choisit de repartir d'une nouvelle (les anciens fichiers restent illisibles). */
export const mediaKeys = {
  lost: () => mediaVault().keyLost(),
  renew: () => mediaVault().renewKey(),
}

/** Le poids des médias gardés sur l'appareil. */
export async function mediaDiskBytes(): Promise<number> {
  return new Directory(dirs().media).size ?? 0
}

/** Au démarrage : ce qu'un arrêt brutal ou une photo abandonnée a laissé. */
export function sweepMedia(db: Db): Promise<{ temp: number; media: number }> {
  return sweepOrphans({ db, fs: files, dirs: dirs(), now: () => new Date() })
}
