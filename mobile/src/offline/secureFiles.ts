import type { MediaVault } from './vault'

/** Le système de fichiers de l'application (privé), réduit à ce dont le coffre a besoin. */
export interface FileSystem {
  read(path: string): Promise<Uint8Array>
  write(path: string, bytes: Uint8Array): Promise<void>
  remove(path: string): Promise<void>
  exists(path: string): Promise<boolean>
}

/**
 * Les médias de preuve sur l'appareil : gardés **chiffrés** dans le dossier
 * privé de l'application (`<empreinte>.<ext>.enc`) ; l'empreinte est celle du
 * fichier en clair, celle que le serveur recalcule. La copie en clair de la
 * caméra est effacée ; une copie temporaire en clair n'existe que le temps de
 * l'envoi, effacée ensuite quoi qu'il arrive (`release`).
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
    const sha256 = await this.digest(plain)
    const path = `${this.dirs.media}/${sha256}.${extension}.enc`
    if (!(await this.fs.exists(path))) await this.fs.write(path, await this.vault.encrypt(plain))
    await this.fs.remove(source)
    return { path, sha256 }
  }

  /** Une copie en clair, le temps de l'envoi ; `release` l'efface. */
  async open(path: string): Promise<{ uri: string; release: () => Promise<void> }> {
    const name = path.split('/').pop()!.replace(/\.enc$/, '')
    const uri = `${this.dirs.temp}/${name}`
    await this.fs.write(uri, await this.vault.decrypt(await this.fs.read(path)))
    return { uri, release: () => this.fs.remove(uri) }
  }
}
