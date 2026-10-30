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

/** Les routes `/api/v1/mobile/auth/*`, enveloppées dans `data`. */
export function authApi(baseUrl: string, fetchFn: typeof fetch = fetch): AuthApi {
  const url = (path: string) => `${baseUrl}/api/v1/mobile/auth/${path}`

  return {
    async login(credentials, device) {
      let response: Response
      try {
        response = await fetchFn(url('login'), { method: 'POST', headers: HEADERS, body: JSON.stringify({ ...credentials, ...device }) })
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
        response = await fetchFn(url('me'), { headers: { ...HEADERS, Authorization: `Bearer ${token}` } })
      } catch {
        return 'offline'
      }
      if (response.status === 401) return 'unauthorized'
      if (response.status === 403) return 'revoked'
      if (!response.ok) return 'offline'
      // Une réponse illisible (portail Wi-Fi captif) vaut une absence de réseau.
      return ((await response.json().catch(() => null)) as { data?: Profile } | null)?.data ?? 'offline'
    },

    async logout(token) {
      // Déconnexion locale même sans réseau : le jeton expirera de lui-même.
      await fetchFn(url('logout'), { method: 'POST', headers: { ...HEADERS, Authorization: `Bearer ${token}` } }).catch(() => undefined)
    },
  }
}
