import { CryptoDigestAlgorithm, digest, getRandomBytes } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'
import * as SecureStore from 'expo-secure-store'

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
    if (file.exists) file.delete()
    file.create()
    file.write(bytes)
  },
  remove: async (path) => {
    const file = new File(path)
    if (file.exists) file.delete()
  },
  exists: async (path) => new File(path).exists,
}

function folder(parent: Directory | string, name: string): string {
  const directory = new Directory(parent, name)
  if (!directory.exists) directory.create({ intermediates: true })
  return directory.uri.replace(/\/$/, '')
}

const hex = async (bytes: Uint8Array) =>
  Array.from(new Uint8Array(await digest(CryptoDigestAlgorithm.SHA256, bytes as Uint8Array<ArrayBuffer>)), (byte) => byte.toString(16).padStart(2, '0')).join('')

let vault: SecureFiles | null = null

export function secureMedia(): SecureFiles {
  vault ??= new SecureFiles(
    files,
    new MediaVault({ get: () => SecureStore.getItemAsync(KEY, OPTIONS), set: (value) => SecureStore.setItemAsync(KEY, value, OPTIONS) }, getRandomBytes),
    hex,
    { media: folder(Paths.document, 'media'), temp: folder(Paths.cache, 'upload') },
  )
  return vault
}

/** Un média pour l'envoi : déchiffré le temps de l'envoi ; un ancien média non chiffré part tel quel. */
export async function openMedia(path: string): Promise<{ uri: string; release: () => Promise<void> }> {
  return path.endsWith('.enc') ? secureMedia().open(path) : { uri: path, release: async () => undefined }
}
