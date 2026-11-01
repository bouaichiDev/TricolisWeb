import type { BootstrapPage, ChangesPage, OutgoingOperation, PushResult, SyncTransport } from './transport'
import { TransportError } from './transport'

export const PROTOCOL = 1

interface HttpOptions {
  baseUrl: string
  token: () => Promise<string | null>
  fetchFn?: typeof fetch
  /** L'horloge de l'appareil, lue à chaque envoi : le serveur en déduit son écart (`sentAtDevice`). */
  now?: () => Date
}

/**
 * Le protocole parlé au serveur (`/api/v1/mobile/sync/*`). Chaque réponse est
 * classée : 401 → jeton expiré (`auth`), 403 `mobile_access_revoked` → accès
 * fermé (`revoked`), autre 403 → périmètre refusé (`scope`), 5xx et 429 →
 * panne serveur, autre 4xx → demande refusée (`invalid`), échec réseau ou
 * réponse illisible (portail Wi-Fi captif) → `network`. NetInfo n'est qu'un
 * indice : seule une réponse du serveur prouve qu'il est joignable.
 */
export function httpTransport({ baseUrl, token, fetchFn = fetch, now = () => new Date() }: HttpOptions): SyncTransport {
  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown | FormData): Promise<T> {
    const bearer = await token()
    if (bearer === null) throw new TransportError('auth', 'Session absente.')

    let response: Response
    try {
      response = await fetchFn(`${baseUrl}/api/v1/mobile/${path}`, {
        method,
        // FormData : le moteur HTTP pose lui-même l'en-tête multipart et sa frontière.
        headers: body instanceof FormData
          ? { Accept: 'application/json', Authorization: `Bearer ${bearer}` }
          : { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
        body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body),
      })
    } catch {
      throw new TransportError('network', 'Serveur injoignable.')
    }

    if (response.ok) {
      try {
        return (await response.json()) as T
      } catch {
        throw new TransportError('network', 'Réponse illisible : le réseau ne mène pas au serveur.')
      }
    }
    if (response.status === 401) throw new TransportError('auth', 'Session expirée.')
    if (response.status === 403) {
      const code = ((await response.json().catch(() => ({}))) as { code?: string }).code
      throw new TransportError(code === 'mobile_access_revoked' ? 'revoked' : 'scope', 'Accès refusé.')
    }
    throw new TransportError(response.status >= 500 || response.status === 429 ? 'server' : 'invalid', `HTTP ${response.status}`)
  }

  return {
    push: async (operations: OutgoingOperation[]) =>
      (await call<{ results: PushResult[] }>('POST', 'sync/operations', { protocol: PROTOCOL, sentAtDevice: now().toISOString(), operations })).results,
    bootstrap: (scope: string, after?: string | null) =>
      call<BootstrapPage>('GET', `sync/bootstrap?scope=${encodeURIComponent(scope)}${after ? `&after=${encodeURIComponent(after)}` : ''}`),
    uploadMedia: async ({ sha256, path, operationId }) => {
      const form = new FormData()
      // React Native lit le fichier depuis son URI : { uri, name, type }.
      form.append('file', { uri: path, name: `${sha256}.jpg`, type: 'image/jpeg' } as unknown as Blob)
      form.append('sha256', sha256)
      form.append('operationId', operationId)
      return (await call<{ data: { documentId: string } }>('POST', 'sync/media', form)).data
    },
    changes: (scope: string, since: string) =>
      call<ChangesPage>('GET', `sync/changes?scope=${encodeURIComponent(scope)}&since=${encodeURIComponent(since)}`),
  }
}
