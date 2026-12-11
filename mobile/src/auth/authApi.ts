import { withTimeout } from '@/offline/timeout'

import type { Credentials, LoginOutcome, Organization, Profile } from './types'

export interface DeviceInfo {
  deviceUid: string
  deviceName: string
  platform: 'android' | 'ios'
  appVersion: string | null
}

export interface AuthApi {
  login(credentials: Credentials, device: DeviceInfo): Promise<LoginOutcome>
  me(token: string): Promise<Profile | 'unauthorized' | 'revoked' | 'offline'>
  logout(token: string): Promise<void>
}

const HEADERS = { Accept: 'application/json', 'Content-Type': 'application/json' }
const TIMEOUT_MS = 30_000
/** `mobile_access_revoked` : le code encore servi par les serveurs d'avant le contrat de la phase 9. */
const REVOKED_CODES = ['access_revoked', 'mobile_access_revoked']

/**
 * Les routes `/api/v1/mobile/auth/*`, enveloppées dans `data`. Un 403 ne ferme
 * la session que s'il porte le code explicite de révocation : sans lui (proxy,
 * pare-feu), c'est une panne temporaire, ni le jeton ni la session ne bougent.
 */
export function authApi(baseUrl: string, fetchFn: typeof fetch = fetch, timeoutMs = TIMEOUT_MS): AuthApi {
  const url = (path: string) => `${baseUrl}/api/v1/mobile/auth/${path}`
  const timed = (path: string, init: RequestInit) => withTimeout(timeoutMs, () => new Error('Le serveur ne répond pas.'), (signal) => fetchFn(url(path), { ...init, signal }))

  return {
    async login(credentials, device) {
      let response: Response
      try {
        response = await timed('login', { method: 'POST', headers: HEADERS, body: JSON.stringify({ ...credentials, ...device }) })
      } catch {
        return { kind: 'offline' }
      }

      const body = (await response.json().catch(() => ({}))) as {
        data?: Profile & { token: string }
        code?: string
        message?: string
        organizations?: Organization[]
        errors?: Record<string, string[]>
      }

      if (response.ok && body.data !== undefined) {
        const { token, ...profile } = body.data
        return { kind: 'ok', token, profile }
      }
      if (body.code === 'organization_selection_required') return { kind: 'choose', organizations: body.organizations ?? [] }

      const first = body.errors === undefined ? undefined : Object.values(body.errors)[0]?.[0]
      return { kind: 'refused', message: first ?? body.message ?? 'Connexion refusée.' }
    },

    async me(token) {
      let response: Response
      try {
        response = await timed('me', { headers: { ...HEADERS, Authorization: `Bearer ${token}` } })
      } catch {
        return 'offline'
      }
      // Un 401 en HTML vient d'un portail ou d'un proxy, pas du serveur : le jeton reste.
      if (response.status === 401) return (await response.json().catch(() => null)) === null ? 'offline' : 'unauthorized'
      if (response.status === 403) {
        const code = ((await response.json().catch(() => null)) as { code?: unknown } | null)?.code
        return typeof code === 'string' && REVOKED_CODES.includes(code) ? 'revoked' : 'offline'
      }
      if (!response.ok) return 'offline'
      // Une réponse illisible (portail Wi-Fi captif) vaut une absence de réseau.
      return ((await response.json().catch(() => null)) as { data?: Profile } | null)?.data ?? 'offline'
    },

    async logout(token) {
      // Déconnexion locale même sans réseau : le jeton expirera de lui-même.
      await timed('logout', { method: 'POST', headers: { ...HEADERS, Authorization: `Bearer ${token}` } }).catch(() => undefined)
    },
  }
}
