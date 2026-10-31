import { gcm } from '@noble/ciphers/aes'

/** Le stockage de la clé : Keychain (iOS) / Keystore (Android) via `expo-secure-store`. */
export interface KeyStore {
  get(): Promise<string | null>
  set(value: string): Promise<void>
}

const VERSION = 1
const NONCE = 12
const KEY = 32

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0))

/**
 * Le coffre des médias de preuve (photos, signatures) : AES-256-GCM, une clé
 * par installation créée au premier usage et gardée dans le stockage sécurisé
 * du système, jamais sur le disque ni dans la base. Chaque fichier scellé porte
 * sa version et son propre nonce ; l'étiquette GCM refuse toute altération.
 */
export class MediaVault {
  private key: Promise<Uint8Array> | null = null

  constructor(private readonly keys: KeyStore, private readonly random: (size: number) => Uint8Array) {}

  async encrypt(plain: Uint8Array): Promise<Uint8Array> {
    const nonce = this.random(NONCE)
    const sealed = gcm(await this.secret(), nonce).encrypt(plain)
    const out = new Uint8Array(1 + NONCE + sealed.length)
    out[0] = VERSION
    out.set(nonce, 1)
    out.set(sealed, 1 + NONCE)
    return out
  }

  async decrypt(sealed: Uint8Array): Promise<Uint8Array> {
    if (sealed[0] !== VERSION) throw new Error('Média chiffré illisible : version inconnue.')
    return gcm(await this.secret(), sealed.subarray(1, 1 + NONCE)).decrypt(sealed.subarray(1 + NONCE))
  }

  private secret(): Promise<Uint8Array> {
    this.key ??= (async () => {
      const stored = await this.keys.get()
      if (stored !== null) return fromBase64(stored)
      const created = this.random(KEY)
      await this.keys.set(toBase64(created))
      return created
    })()
    return this.key
  }
}
