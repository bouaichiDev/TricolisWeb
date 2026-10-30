import type { BootstrapPage, ChangesPage, OutgoingOperation, PushResult, SyncTransport } from './transport'
import { TransportError } from './transport'

export const PROTOCOL = 1

interface HttpOptions {
  baseUrl: string
  token: () => Promise<string | null>
  fetchFn?: typeof fetch
}

/**
 * Le protocole parlé au serveur (`/api/v1/mobile/sync/*`). Chaque réponse est
 * classée : 401 → jeton expiré (`auth`), 403 `mobile_access_revoked` → accès
 * fermé (`revoked`), autre 403 → périmètre refusé (`scope`), 5xx → panne
 * serveur, échec réseau → `network`. NetInfo n'est qu'un indice : seule une
 * réponse du serveur prouve qu'il est joignable.
 */
export function httpTransport({ baseUrl, token, fetchFn = fetch }: HttpOptions): SyncTransport {
  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    const bearer = await token()
    if (bearer === null) throw new TransportError('auth', 'Session absente.')

    let response: Response
    try {
      response = await fetchFn(`${baseUrl}/api/v1/mobile/${path}`, {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new TransportError('network', 'Serveur injoignable.')
    }

    if (response.ok) return (await response.json()) as T
    if (response.status === 401) throw new TransportError('auth', 'Session expirée.')
    if (response.status === 403) {
      const code = ((await response.json().catch(() => ({}))) as { code?: string }).code
      throw new TransportError(code === 'mobile_access_revoked' ? 'revoked' : 'scope', 'Accès refusé.')
    }
    throw new TransportError(response.status >= 500 || response.status === 429 ? 'server' : 'network', `HTTP ${response.status}`)
  }

  return {
    push: async (operations: OutgoingOperation[]) =>
      (await call<{ results: PushResult[] }>('POST', 'sync/operations', { protocol: PROTOCOL, operations })).results,
    bootstrap: (scope: string, after?: string | null) =>
      call<BootstrapPage>('GET', `sync/bootstrap?scope=${encodeURIComponent(scope)}${after ? `&after=${encodeURIComponent(after)}` : ''}`),
    changes: (scope: string, since: string) =>
      call<ChangesPage>('GET', `sync/changes?scope=${encodeURIComponent(scope)}&since=${encodeURIComponent(since)}`),
  }
}
