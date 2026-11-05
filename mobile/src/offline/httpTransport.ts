import { withTimeout } from './timeout'
import type { BootstrapPage, ChangesPage, OutgoingOperation, PushResult, SyncTransport } from './transport'
import { TransportError } from './transport'

export const PROTOCOL = 1

/** Un serveur qui ne répond plus ne retient pas le passage : 30 s pour le JSON, 120 s pour un média. */
export const DEFAULT_TIMEOUTS = { json: 30_000, media: 120_000 }

/** `mobile_access_revoked` : le code encore servi par les serveurs d'avant le contrat de la phase 9. */
const REVOKED_CODES = ['access_revoked', 'mobile_access_revoked']
const TOO_LARGE = 'HTTP 413'

interface HttpOptions {
  baseUrl: string
  token: () => Promise<string | null>
  fetchFn?: typeof fetch
  /** L'horloge de l'appareil, lue à chaque envoi : le serveur en déduit son écart (`sentAtDevice`). */
  now?: () => Date
  timeouts?: { json: number; media: number }
  /** L'en-tête `Date` de chaque réponse : sert à dire que l'horloge de l'appareil s'écarte, jamais à corriger une heure envoyée. */
  onServerDate?: (date: string | null) => void
  /**
   * La pièce d'un média dans le formulaire. Le `fetch` d'Expo refuse la forme React Native `{ uri, name, type }`
   * (« Unsupported FormDataPart implementation ») : il lui faut un objet qui donne ses octets (`File` d'`expo-file-system`).
   */
  filePart?: (uri: string) => unknown
  /** Octets envoyés et reçus, pour les compteurs de diagnostic. */
  onTraffic?: (sent: number, received: number) => void
}

const unexpected = () => new TransportError('network', 'Réponse inattendue : le réseau ne mène pas au serveur.')

/**
 * Pourquoi une réponse échoue. Seuls les codes explicites du protocole valent
 * décision : 401 en JSON jeton expiré ; 403 `access_revoked` accès fermé, 403
 * `scope_revoked` périmètre retiré ; 426 `upgrade_required` application trop
 * ancienne ; 410 `resync_required` curseur trop vieux ; 422 avec ses `errors` de
 * validation, refus du lot. Tout le reste (proxy, WAF, portail, page de maintenance,
 * 429, 5xx) est temporaire : rien n'est rejeté ni effacé pour une réponse que le
 * serveur n'a peut-être jamais donnée.
 */
async function failureOf(status: number, read: () => Promise<string>): Promise<TransportError> {
  const body = await read().then((text) => JSON.parse(text) as { code?: unknown; errors?: unknown } | null).catch(() => null)
  const code = body?.code

  if (status === 401 && typeof body === 'object' && body !== null) return new TransportError('auth', 'Session expirée.')
  if (status === 403 && typeof code === 'string' && REVOKED_CODES.includes(code)) return new TransportError('revoked', 'Accès fermé.')
  if (status === 403 && code === 'scope_revoked') return new TransportError('scope', 'Périmètre retiré.')
  if (status === 426 && code === 'upgrade_required') return new TransportError('upgrade', 'Application trop ancienne.')
  if (status === 410 && code === 'resync_required') return new TransportError('resync', 'Curseur trop ancien.')
  if (status === 422 && typeof body?.errors === 'object' && body.errors !== null) return new TransportError('invalid', 'HTTP 422')
  return new TransportError('server', `HTTP ${status}`, status === 429 ? 'rate_limited' : null)
}

/**
 * Le protocole parlé au serveur (`/api/v1/mobile/sync/*`). Échec réseau, délai
 * dépassé ou réponse illisible (portail Wi-Fi captif) → `network`. NetInfo n'est
 * qu'un indice : seule une réponse du serveur prouve qu'il est joignable.
 */
export function httpTransport({ baseUrl, token, fetchFn = fetch, now = () => new Date(), timeouts = DEFAULT_TIMEOUTS, onServerDate, filePart, onTraffic }: HttpOptions): SyncTransport {
  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown | FormData, ms = timeouts.json, mediaBytes?: number): Promise<T> {
    const bearer = await token()
    if (bearer === null) throw new TransportError('auth', 'Session absente.')
    const sent = body === undefined || body instanceof FormData ? undefined : JSON.stringify(body)

    return withTimeout(ms, () => new TransportError('network', 'Le serveur ne répond pas.', 'timeout'), async (signal) => {
      let response: Response
      try {
        response = await fetchFn(`${baseUrl}/api/v1/mobile/${path}`, {
          method,
          signal,
          // FormData : le moteur HTTP pose lui-même l'en-tête multipart et sa frontière.
          headers: body instanceof FormData
            ? { Accept: 'application/json', Authorization: `Bearer ${bearer}` }
            : { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${bearer}` },
          body: body instanceof FormData ? body : sent,
        })
      } catch {
        throw new TransportError('network', 'Serveur injoignable.')
      }

      onServerDate?.(response.headers?.get?.('date') ?? null)
      let received = 0
      const read = async () => {
        const text = await response.text()
        received = text.length
        return text
      }
      try {
        if (!response.ok) throw await failureOf(response.status, read)
        try {
          return JSON.parse(await read()) as T
        } catch {
          throw new TransportError('network', 'Réponse illisible : le réseau ne mène pas au serveur.')
        }
      } finally {
        onTraffic?.(mediaBytes ?? sent?.length ?? 0, received)
      }
    })
  }

  return {
    push: async (operations: OutgoingOperation[]) => {
      const { results } = await call<{ results: PushResult[] }>('POST', 'sync/operations', { protocol: PROTOCOL, sentAtDevice: now().toISOString(), operations })
      if (!Array.isArray(results)) throw unexpected()
      return results
    },
    bootstrap: async (scope: string, after?: string | null) => {
      const page = await call<BootstrapPage>('GET', `sync/bootstrap?protocol=${PROTOCOL}&scope=${encodeURIComponent(scope)}${after ? `&after=${encodeURIComponent(after)}` : ''}`)
      if (typeof page.entities !== 'object' || page.entities === null || typeof page.cursor !== 'string') throw unexpected()
      return page
    },
    uploadMedia: async ({ sha256, path, operationId, size }) => {
      const form = new FormData()
      if (filePart === undefined) throw new Error('filePart manquant : le transport ne sait pas lire un média.')
      form.append('file', filePart(path) as Blob)
      form.append('sha256', sha256)
      form.append('operationId', operationId)
      form.append('protocol', String(PROTOCOL))
      try {
        return (await call<{ data: { documentId: string } }>('POST', 'sync/media', form, timeouts.media, size)).data
      } catch (error) {
        // Trop gros pour un intermédiaire : ce fichier-là seul est refusé, il ne retient pas tout le passage à chaque essai.
        if (error instanceof TransportError && error.message === TOO_LARGE) throw new TransportError('invalid', TOO_LARGE)
        throw error
      }
    },
    changes: async (scope: string, since: string, etag?: string | null) => {
      const page = await call<ChangesPage>('GET', `sync/changes?protocol=${PROTOCOL}&scope=${encodeURIComponent(scope)}&since=${encodeURIComponent(since)}${etag ? `&etag=${encodeURIComponent(etag)}` : ''}`)
      if (typeof page.upserts !== 'object' || page.upserts === null || typeof page.cursor !== 'string') throw unexpected()
      return page
    },
  }
}
