import type { AuthApi, DeviceInfo } from './authApi'
import type { Credentials, Organization, Profile } from './types'

export type SessionNotice = 'revoked' | 'expired' | 'other-account' | 'unassigned'

export type SessionState =
  | { status: 'loading' }
  /** `accountChange` : un autre compte arrive, et ces opérations refusées ou en conflit seraient effacées : l'agent choisit. */
  | { status: 'signedOut'; notice: SessionNotice | null; error: string | null; pending: number; accountChange?: AccountChange }
  | { status: 'choosing'; organizations: Organization[] }
  | { status: 'signedIn'; profile: Profile }

export interface AccountChange {
  operations: number
  media: number
}

export interface SecretStore {
  get(key: string): Promise<string | null>
  set(key: string, value: string): Promise<void>
  remove(key: string): Promise<void>
}

/** Ce que la session doit savoir des données locales (outbox, cache). */
export interface LocalData {
  pendingCount(): Promise<number>
  /** Ce qu'un changement de compte effacerait : opérations refusées ou en conflit, et leurs fichiers. */
  atRisk(): Promise<AccountChange>
  profile(): Promise<Profile | null>
  saveProfile(profile: Profile | null): Promise<void>
  /** Un autre compte (ou une autre organisation) arrive : cache, journal et médias effacés. */
  resetForAccount(): Promise<void>
  /** L'accès est fermé : le cache et le profil partent, la file et les médias restent pour la reconnexion. */
  forgetPersonalData(): Promise<void>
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
 * partiront à la reconnexion du même compte. Un autre compte — ou le même
 * dans une autre organisation — ne peut pas se connecter tant qu'elles
 * attendent, pour qu'elles ne partent jamais sous une autre identité ; et des
 * opérations refusées ou en conflit (des preuves, peut-être) ne s'effacent jamais
 * sans que l'agent l'ait choisi. Une session sans dépôt ni tournée se ferme.
 */
export class Session {
  private state: SessionState = { status: 'loading' }
  private readonly listeners = new Set<(state: SessionState) => void>()
  private credentials: Credentials | null = null
  private awaitingChange: { token: string; profile: Profile } | null = null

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
    try {
      const [token, profile] = await Promise.all([this.token(), this.deps.local.profile()])
      if (token === null || profile === null) return await this.signedOut(null)

      this.set({ status: 'signedIn', profile })
      const fresh = await this.deps.api.me(token)
      if (fresh === 'unauthorized') return await this.end('expired')
      if (fresh === 'revoked') return await this.end('revoked')
      if (fresh !== 'offline') await this.open(token, fresh)
    } catch {
      // Stockage illisible au démarrage : on garde la session ouverte si elle l'est, sinon la connexion.
      if (this.state.status === 'loading') this.set({ status: 'signedOut', notice: null, error: null, pending: 0 })
    }
  }

  async login(credentials: Credentials): Promise<void> {
    this.credentials = credentials
    const outcome = await this.deps.api.login(credentials, await this.deps.device())

    if (outcome.kind === 'choose') return this.set({ status: 'choosing', organizations: outcome.organizations })
    this.credentials = null
    if (outcome.kind === 'offline') return this.signedOut(null, 'Serveur injoignable. Vérifiez la connexion.')
    if (outcome.kind === 'refused') return this.signedOut(null, outcome.message)

    const previous = await this.deps.local.profile()
    if (previous !== null && (previous.user.id !== outcome.profile.user.id || previous.organization.id !== outcome.profile.organization.id)) {
      if (await this.deps.local.pendingCount() > 0) {
        await this.deps.api.logout(outcome.token)
        return this.signedOut('other-account')
      }
      const atRisk = await this.deps.local.atRisk()
      if (atRisk.operations > 0) {
        this.awaitingChange = { token: outcome.token, profile: outcome.profile }
        return this.set({ status: 'signedOut', notice: null, error: null, pending: 0, accountChange: atRisk })
      }
      await this.deps.local.resetForAccount()
    }

    await this.open(outcome.token, outcome.profile)
  }

  /** L'agent accepte d'effacer les opérations refusées et leurs fichiers pour ouvrir le nouveau compte. */
  async confirmAccountChange(): Promise<void> {
    const change = this.awaitingChange
    if (change === null) return
    this.awaitingChange = null
    await this.deps.local.resetForAccount()
    await this.open(change.token, change.profile)
  }

  /** L'agent renonce : le jeton du nouveau compte est fermé, rien n'est effacé. */
  async cancelAccountChange(): Promise<void> {
    const change = this.awaitingChange
    this.awaitingChange = null
    if (change !== null) await this.deps.api.logout(change.token)
    await this.signedOut(null)
  }

  /** Au retour de l'application : permissions et périmètres peuvent avoir changé. Hors ligne, rien ne bouge. */
  async refresh(): Promise<void> {
    if (this.state.status !== 'signedIn') return
    const token = await this.token()
    if (token === null) return
    const fresh = await this.deps.api.me(token)
    if (this.state.status !== 'signedIn') return
    if (fresh === 'unauthorized') return this.end('expired')
    if (fresh === 'revoked') return this.end('revoked')
    if (fresh !== 'offline') await this.open(token, fresh)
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
    if (notice === 'revoked') await this.deps.local.forgetPersonalData().catch(() => undefined)
    await this.signedOut(notice)
  }

  private async open(token: string, profile: Profile): Promise<void> {
    if (profile.spaces.length === 0) {
      // Plus aucun espace (fiche désactivée) alors que des gestes attendent : la session reste, sur son profil en cache,
      // le temps de les envoyer : ce qui est déjà fait sur le terrain ne reste pas bloqué sur l'appareil.
      if (this.state.status === 'signedIn' && await this.deps.local.pendingCount() > 0) return
      await this.deps.api.logout(token)
      await this.deps.secrets.remove(TOKEN)
      return this.signedOut('unassigned')
    }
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
