import type { AuthApi, DeviceInfo } from './authApi'
import type { Credentials, Organization, Profile } from './types'

export type SessionNotice = 'revoked' | 'expired' | 'other-account'

export type SessionState =
  | { status: 'loading' }
  | { status: 'signedOut'; notice: SessionNotice | null; error: string | null; pending: number }
  | { status: 'choosing'; organizations: Organization[] }
  | { status: 'signedIn'; profile: Profile }

export interface SecretStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

/** Ce que la session doit savoir des données locales (outbox, cache). */
export interface LocalData {
  pendingCount(): Promise<number>
  profile(): Promise<Profile | null>
  saveProfile(profile: Profile | null): Promise<void>
  /** Efface le cache d'entités : un autre compte arrive sur l'appareil. */
  resetCache(): Promise<void>
}

interface SessionDeps {
  api: AuthApi
  secrets: SecretStore
  local: LocalData
  device: () => Promise<DeviceInfo>
}

const TOKEN = 'mobile.token'

/**
 * La session de l'application, hors de React pour être testée seule.
 *
 * Le jeton reste dans le stockage sécurisé ; le profil, dans la base locale,
 * pour démarrer sans réseau. Un accès fermé ou un jeton expiré ramène à la
 * connexion sans jamais toucher à l'outbox : les opérations en attente
 * partiront à la reconnexion du même compte. Un autre compte ne peut pas se
 * connecter tant qu'elles attendent, pour qu'elles ne partent jamais sous
 * une autre identité.
 */
export class Session {
  private state: SessionState = { status: 'loading' }
  private readonly listeners = new Set<(state: SessionState) => void>()
  private credentials: Credentials | null = null

  constructor(private readonly deps: SessionDeps) {}

  get current(): SessionState {
    return this.state
  }

  subscribe(listener: (state: SessionState) => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  async token(): Promise<string | null> {
    return this.deps.secrets.get(TOKEN)
  }

  /** Au démarrage : le profil en cache ouvre tout de suite, `me` le rafraîchit. */
  async restore(): Promise<void> {
    const [token, profile] = await Promise.all([this.token(), this.deps.local.profile()])
    if (token === null || profile === null) return this.signedOut(null)

    this.set({ status: 'signedIn', profile })
    const fresh = await this.deps.api.me(token)
    if (fresh === 'unauthorized') return this.end('expired')
    if (fresh === 'revoked') return this.end('revoked')
    if (fresh !== 'offline') await this.open(token, fresh)
  }

  async login(credentials: Credentials): Promise<void> {
    this.credentials = credentials
    const outcome = await this.deps.api.login(credentials, await this.deps.device())

    if (outcome.kind === 'choose') return this.set({ status: 'choosing', organizations: outcome.organizations })
    this.credentials = null
    if (outcome.kind === 'offline') return this.signedOut(null, 'Serveur injoignable. Vérifiez la connexion.')
    if (outcome.kind === 'refused') return this.signedOut(null, outcome.message)

    const previous = await this.deps.local.profile()
    if (previous !== null && previous.user.id !== outcome.profile.user.id) {
      if (await this.deps.local.pendingCount() > 0) {
        await this.deps.api.logout(outcome.token)
        return this.signedOut('other-account')
      }
      await this.deps.local.resetCache()
    }

    await this.open(outcome.token, outcome.profile)
  }

  async chooseOrganization(organizationId: string): Promise<void> {
    if (this.credentials === null) return this.signedOut(null)
    await this.login({ ...this.credentials, organizationId })
  }

  async logout(): Promise<void> {
    const token = await this.token()
    if (token !== null) await this.deps.api.logout(token)
    await this.deps.secrets.remove(TOKEN)
    await this.signedOut(null)
  }

  /** Le serveur a refusé le jeton (`expired`) ou fermé l'accès (`revoked`). */
  async end(notice: 'revoked' | 'expired'): Promise<void> {
    await this.deps.secrets.remove(TOKEN)
    await this.signedOut(notice)
  }

  private async open(token: string, profile: Profile): Promise<void> {
    await this.deps.secrets.set(TOKEN, token)
    await this.deps.local.saveProfile(profile)
    this.set({ status: 'signedIn', profile })
  }

  private async signedOut(notice: SessionNotice | null, error: string | null = null): Promise<void> {
    this.set({ status: 'signedOut', notice, error, pending: await this.deps.local.pendingCount() })
  }

  private set(state: SessionState): void {
    this.state = state
    this.listeners.forEach((listener) => listener(state))
  }
}
