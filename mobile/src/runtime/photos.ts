import { Directory, Paths } from 'expo-file-system'

import { secureMedia } from './secureMedia'

/**
 * Range une photo ou une signature prise sur l'appareil : **chiffrée** dans le
 * dossier privé de l'application (le cache peut être vidé par le système avant
 * l'envoi), la copie en clair de la caméra effacée. L'empreinte SHA-256 du
 * fichier en clair l'identifie auprès du serveur.
 */
export async function storePhoto(uri: string, extension: 'jpg' | 'png' = 'jpg'): Promise<{ path: string; sha256: string }> {
  return secureMedia().keep(uri, extension)
}

/** Un autre compte sur l'appareil : les photos du précédent ne restent pas. */
export function clearPhotos(): void {
  const media = new Directory(Paths.document, 'media')
  if (media.exists) media.delete()
}
