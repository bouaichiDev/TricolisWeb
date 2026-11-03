import { Directory, File, Paths } from 'expo-file-system'
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator'

import { DiskFull } from '@/offline/mediaErrors'
import { resizeFor } from '@/offline/photoSize'

import { secureMedia } from './secureMedia'

/** Sous cette place libre, on prévient avant de prendre une preuve qu'on ne pourrait pas écrire. */
const MINIMUM_FREE_BYTES = 30 * 1024 * 1024
const JPEG_QUALITY = 0.7

function ensureSpace(): void {
  // `availableDiskSpace` peut échouer selon la plateforme : l'écriture dira alors elle-même si le disque est plein.
  let free = Number.POSITIVE_INFINITY
  try {
    free = Paths.availableDiskSpace
  } catch {
    return
  }
  if (free < MINIMUM_FREE_BYTES) throw new DiskFull()
}

/**
 * Réduite à 2048 px au plus et recompressée **avant** l'empreinte : le serveur
 * recalcule celle du fichier envoyé, le même. Si la réduction échoue, la photo
 * d'origine sert : une preuve lourde vaut mieux qu'une preuve perdue.
 */
async function shrunk(uri: string): Promise<string> {
  try {
    const { width, height } = await ImageManipulator.manipulate(uri).renderAsync()
    const size = resizeFor(width, height)
    if (size === null) return uri
    const context = ImageManipulator.manipulate(uri)
    context.resize(size)
    const saved = await (await context.renderAsync()).saveAsync({ compress: JPEG_QUALITY, format: SaveFormat.JPEG })
    const original = new File(uri)
    if (original.exists) original.delete()
    return saved.uri
  } catch {
    return uri
  }
}

/**
 * Range une photo ou une signature prise sur l'appareil : **chiffrée** dans le
 * dossier privé de l'application (le cache peut être vidé par le système avant
 * l'envoi), la copie en clair de la caméra effacée. L'empreinte SHA-256 du
 * fichier en clair l'identifie auprès du serveur. Disque plein ou fichier trop
 * lourd : une erreur claire (`storageMessage`), jamais une preuve écrite à moitié.
 */
export async function storePhoto(uri: string, extension: 'jpg' | 'png' = 'jpg'): Promise<{ path: string; sha256: string }> {
  let current = uri
  try {
    ensureSpace()
    if (extension === 'jpg') current = await shrunk(uri)
    return await secureMedia().keep(current, extension)
  } catch (error) {
    // Refusée : rien ne cite cette copie en clair, et l'écran dit de reprendre la photo. Elle ne reste pas dans le cache.
    forget(current)
    throw error
  }
}

function forget(uri: string): void {
  try {
    const file = new File(uri)
    if (file.exists) file.delete()
  } catch {
    // Le système vide son cache : on n'ajoute pas une seconde erreur à la première.
  }
}

/** Un autre compte sur l'appareil : les photos du précédent ne restent pas. */
export function clearPhotos(): void {
  const media = new Directory(Paths.document, 'media')
  if (media.exists) media.delete()
}
