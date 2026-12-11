import { gcm } from '@noble/ciphers/aes'

import { MediaKeyLost, MediaTemporarilyUnavailable } from './mediaErrors'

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
 *
 * Une clé absente alors que des fichiers chiffrés existent n'est jamais remplacée
 * en silence (tous deviendraient illisibles sans que personne le sache) : `MediaKeyLost`,
 * jusqu'au choix explicite de `renewKey`. Un trousseau qui ne répond pas est
 * une panne passagère, jamais une clé perdue.
 */
export class MediaVault {
  private key: Uint8Array | null = null
  private loading: Promise<Uint8Array> | null = null

  constructor(
    private readonly keys: KeyStore,
    private readonly random: (size: number) => Uint8Array,
    private readonly sealedFilesExist: () => Promise<boolean> = async () => false,
  ) {}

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

  /** La clé a-t-elle disparu alors que des fichiers chiffrés restent ? */
  async keyLost(): Promise<boolean> {
    return (await this.stored()) === null && this.sealedFilesExist()
  }

  /** Repartir d'une nouvelle clé, en connaissance de cause : les anciens fichiers restent illisibles, et gardés. */
  async renewKey(): Promise<void> {
    await this.create()
  }

  /** Une seule lecture à la fois : deux premiers chiffrements simultanés créeraient deux clés, et les fichiers de la première seraient perdus. */
  private secret(): Promise<Uint8Array> {
    if (this.key !== null) return Promise.resolve(this.key)
    this.loading ??= this.load().finally(() => { this.loading = null })
    return this.loading
  }

  private async load(): Promise<Uint8Array> {
    const stored = await this.stored()
    if (stored !== null) {
      this.key = fromBase64(stored)
      return this.key
    }
    if (await this.sealedFilesExist()) throw new MediaKeyLost()
    return this.create()
  }

  private async stored(): Promise<string | null> {
    try {
      return await this.keys.get()
    } catch (error) {
      throw new MediaTemporarilyUnavailable(`Trousseau indisponible : ${String(error)}`)
    }
  }

  private async create(): Promise<Uint8Array> {
    const created = this.random(KEY)
    await this.keys.set(toBase64(created))
    this.key = created
    return created
  }
}
