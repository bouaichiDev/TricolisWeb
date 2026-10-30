import { CryptoDigestAlgorithm, digest } from 'expo-crypto'
import { Directory, File, Paths } from 'expo-file-system'

/**
 * Range une photo prise par la caméra dans le dossier privé de
 * l'application (le cache peut être vidé par le système avant l'envoi) et
 * calcule son empreinte SHA-256, qui l'identifie auprès du serveur.
 */
export async function storePhoto(uri: string): Promise<{ path: string; sha256: string }> {
  const source = new File(uri)
  const hash = await digest(CryptoDigestAlgorithm.SHA256, await source.bytes())
  const sha256 = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('')

  const folder = new Directory(Paths.document, 'media')
  if (!folder.exists) folder.create({ intermediates: true })
  const target = new File(folder, `${sha256}.jpg`)
  if (!target.exists) await source.copy(target)

  return { path: target.uri, sha256 }
}
