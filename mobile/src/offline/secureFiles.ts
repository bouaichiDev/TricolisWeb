import { MediaTemporarilyUnavailable, MediaTooLarge } from './mediaErrors'
import type { MediaVault } from './vault'

/** Le système de fichiers de l'application (privé), réduit à ce dont le coffre a besoin. */
export interface FileSystem {
  read(path: string): Promise<Uint8Array>
  write(path: string, bytes: Uint8Array): Promise<void>
  /** Sur un même dossier : le fichier apparaît entier ou pas du tout. */
  move(from: string, to: string): Promise<void>
  remove(path: string): Promise<void>
  exists(path: string): Promise<boolean>
  /** `modifiedAt` : en millisecondes, nul si inconnu. */
  list(directory: string): Promise<{ path: string; modifiedAt: number | null }[]>
}

/** La limite du serveur (`mobile.sync.max_media_kilobytes`), vérifiée à la prise de la photo. */
export const MAX_MEDIA_BYTES = 10 * 1024 * 1024

const MEDIA_FOLDER = 'media'

/**
 * Les médias de preuve sur l'appareil : gardés **chiffrés** dans le dossier
 * privé de l'application (`<empreinte>.<ext>.enc`) ; l'empreinte est celle du
 * fichier en clair, celle que le serveur recalcule. La copie en clair de la
 * caméra est effacée ; une copie temporaire en clair n'existe que le temps de
 * l'envoi, effacée ensuite quoi qu'il arrive (`release`).
 *
 * Une écriture passe par un fichier temporaire déplacé une fois complet : disque
 * plein, aucun fichier à moitié écrit ne passe pour bon. Le chemin gardé en base
 * est relu avec le dossier **courant** : iOS change celui de l'application à
 * chaque mise à jour.
 */
export class SecureFiles {
  constructor(
    private readonly fs: FileSystem,
    private readonly vault: MediaVault,
    private readonly digest: (bytes: Uint8Array) => Promise<string>,
    private readonly dirs: { media: string; temp: string },
  ) {}

  async keep(source: string, extension: string): Promise<{ path: string; sha256: string }> {
    const plain = await this.fs.read(source)
    if (plain.length > MAX_MEDIA_BYTES) throw new MediaTooLarge(plain.length)
    const sha256 = await this.digest(plain)
    const path = `${this.dirs.media}/${sha256}.${extension}.enc`
    if (!(await this.fs.exists(path))) await this.writeWhole(path, await this.vault.encrypt(plain))
    await this.fs.remove(source)
    return { path, sha256 }
  }

  /** Une copie en clair, le temps de l'envoi ; `release` l'efface. */
  async open(path: string): Promise<{ uri: string; release: () => Promise<void>; size: number }> {
    const name = (path.split('/').pop() as string).replace(/\.enc$/, '')
    const uri = `${this.dirs.temp}/${name}`
    const plain = await this.vault.decrypt(await this.fs.read(this.current(path)))
    try {
      await this.fs.write(uri, plain)
    } catch (error) {
      await this.fs.remove(uri).catch(() => undefined)
      throw new MediaTemporarilyUnavailable(`Copie d’envoi impossible : ${String(error)}`)
    }
    return { uri, release: () => this.fs.remove(uri), size: plain.length }
  }

  exists(path: string): Promise<boolean> {
    return this.fs.exists(this.current(path))
  }

  remove(path: string): Promise<void> {
    return this.fs.remove(this.current(path))
  }

  /** Le chemin d'un média dans le dossier courant ; un fichier rangé ailleurs ne bouge pas. */
  current(path: string): string {
    const parts = path.split('/')
    return parts.at(-2) === MEDIA_FOLDER ? `${this.dirs.media}/${parts.at(-1)}` : path
  }

  private async writeWhole(path: string, bytes: Uint8Array): Promise<void> {
    const temporary = `${path}.tmp`
    try {
      await this.fs.write(temporary, bytes)
      await this.fs.move(temporary, path)
    } catch (error) {
      await this.fs.remove(temporary).catch(() => undefined)
      throw error
    }
  }
}
