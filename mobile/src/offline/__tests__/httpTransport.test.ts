import { Backoff } from '../backoff'
import { DEFAULT_TIMEOUTS, httpTransport } from '../httpTransport'
import { TransportError } from '../transport'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

function transport(response: Response | Error, token: string | null = 'jeton') {
  const calls: { url: string; init: RequestInit }[] = []
  const fetchFn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init })
    if (response instanceof Error) throw response
    return response
  }) as unknown as typeof fetch

  return { calls, sync: httpTransport({ baseUrl: 'https://api.test', token: async () => token, fetchFn, now: () => new Date('2026-11-04T08:00:00Z') }) }
}

describe('transport HTTP du protocole', () => {
  it('envoie le lot avec le protocole, l’heure de l’appareil et le jeton', async () => {
    const { calls, sync } = transport(json(200, { results: [{ operationId: 'a', result: 'accepted' }] }))

    expect(await sync.push([])).toEqual([{ operationId: 'a', result: 'accepted' }])
    expect(calls[0].url).toBe('https://api.test/api/v1/mobile/sync/operations')
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ protocol: 1, sentAtDevice: '2026-11-04T08:00:00.000Z', operations: [] })
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer jeton')
  })

  it.each([
    ['jeton expiré', json(401, {}), 'auth'],
    ['accès fermé', json(403, { code: 'access_revoked' }), 'revoked'],
    ['accès fermé (ancien code du serveur)', json(403, { code: 'mobile_access_revoked' }), 'revoked'],
    ['périmètre retiré', json(403, { code: 'scope_revoked' }), 'scope'],
    ['403 sans code, d’un serveur intermédiaire : temporaire', new Response('<html>Forbidden by WAF</html>', { status: 403 }), 'server'],
    ['403 JSON sans code connu : temporaire', json(403, { message: 'non' }), 'server'],
    ['panne serveur', json(503, {}), 'server'],
    ['trop de demandes', json(429, {}), 'server'],
    ['page 404 d’un proxy : temporaire, jamais un refus', new Response('<html>not found</html>', { status: 404 }), 'server'],
    ['autre 4xx : temporaire', json(400, {}), 'server'],
    ['réseau coupé', new TypeError('Network request failed'), 'network'],
    ['refus de lot', json(422, { message: 'non', errors: { operations: ['non'] } }), 'invalid'],
    ['protocole trop ancien', json(426, { code: 'upgrade_required', minProtocol: 2 }), 'upgrade'],
    ['426 sans code : temporaire', new Response('<html>Upgrade</html>', { status: 426 }), 'server'],
    ['curseur trop vieux', json(410, { code: 'resync_required' }), 'resync'],
    ['410 sans code : temporaire', json(410, {}), 'server'],
    ['portail captif', new Response('<html>Wi-Fi</html>', { status: 200 }), 'network'],
  ])('classe un échec : %s', async (_label, response, kind) => {
    const { sync } = transport(response as Response | Error)

    await expect(sync.changes('depot:D1', 'c')).rejects.toMatchObject({ kind })
  })

  it('n’appelle pas le serveur sans session', async () => {
    const { calls, sync } = transport(json(200, {}), null)

    await expect(sync.bootstrap('driver')).rejects.toBeInstanceOf(TransportError)
    expect(calls).toHaveLength(0)
  })
})

describe('délais réseau', () => {
  const never = (seen: AbortSignal[]) => ((_url: string, init: RequestInit) => {
    seen.push(init.signal as AbortSignal)
    return new Promise(() => undefined)
  }) as unknown as typeof fetch

  it('un serveur qui ne répond jamais finit en `network`, et la demande est annulée', async () => {
    const seen: AbortSignal[] = []
    const sync = httpTransport({ baseUrl: 'https://api.test', token: async () => 'jeton', filePart: (uri) => ({ uri }), fetchFn: never(seen), timeouts: { json: 5, media: 5 } })

    await expect(sync.changes('driver', 'c')).rejects.toMatchObject({ kind: 'network' })
    expect(seen[0].aborted).toBe(true)
  })

  it('un délai dépassé se distingue d’un serveur injoignable, sans changer de classe', async () => {
    const unreachable = httpTransport({ baseUrl: 'https://api.test', token: async () => 'jeton', filePart: (uri) => ({ uri }), fetchFn: (async () => { throw new TypeError('réseau') }) as unknown as typeof fetch })
    const limited = httpTransport({ baseUrl: 'https://api.test', token: async () => 'jeton', filePart: (uri) => ({ uri }), fetchFn: (async () => json(429, {})) as unknown as typeof fetch })
    const silent = httpTransport({ baseUrl: 'https://api.test', token: async () => 'jeton', filePart: (uri) => ({ uri }), fetchFn: never([]), timeouts: { json: 5, media: 5 } })
    const upload = { sha256: 'a', path: 'file:///a.jpg', operationId: 'op' }

    await expect(silent.uploadMedia(upload)).rejects.toMatchObject({ kind: 'network', reason: 'timeout', message: 'Le serveur ne répond pas.' })
    await expect(unreachable.uploadMedia(upload)).rejects.toMatchObject({ kind: 'network', reason: null, message: 'Serveur injoignable.' })
    await expect(limited.uploadMedia(upload)).rejects.toMatchObject({ kind: 'server', reason: 'rate_limited' })
  })

  it('une réponse dont le corps n’arrive jamais finit aussi en `network`', async () => {
    const fetchFn = (async () => ({ ok: true, status: 200, text: () => new Promise(() => undefined) })) as unknown as typeof fetch
    const sync = httpTransport({ baseUrl: 'https://api.test', token: async () => 'jeton', filePart: (uri) => ({ uri }), fetchFn, timeouts: { json: 5, media: 5 } })

    await expect(sync.push([])).rejects.toMatchObject({ kind: 'network' })
  })

  it('un média a son propre délai, plus long', async () => {
    const seen: AbortSignal[] = []
    const sync = httpTransport({ baseUrl: 'https://api.test', token: async () => 'jeton', filePart: (uri) => ({ uri }), fetchFn: never(seen), timeouts: { json: 100_000, media: 5 } })

    await expect(sync.uploadMedia({ sha256: 'a', path: 'file:///a.jpg', operationId: 'op' })).rejects.toMatchObject({ kind: 'network' })
  })

  it('par défaut : 30 s pour le JSON, 120 s pour un média', () => {
    expect(DEFAULT_TIMEOUTS).toEqual({ json: 30_000, media: 120_000 })
  })
})

describe('empreinte d’instantané et compteurs', () => {
  it('envoie l’empreinte du périmètre sur `changes`', async () => {
    const { calls, sync } = transport(json(200, { upserts: {}, tombstones: [], cursor: 'c2', etag: 'E2', snapshotsUnchanged: true }))

    expect(await sync.changes('depot:D1', 'c1', 'E 1')).toMatchObject({ etag: 'E2', snapshotsUnchanged: true })
    expect(calls[0].url).toBe('https://api.test/api/v1/mobile/sync/changes?protocol=1&scope=depot%3AD1&since=c1&etag=E%201')
  })

  it('compte les octets envoyés et reçus', async () => {
    const traffic: [number, number][] = []
    const fetchFn = (async () => json(200, { results: [] })) as unknown as typeof fetch
    const sync = httpTransport({ baseUrl: 'https://api.test', token: async () => 'jeton', filePart: (uri) => ({ uri }), fetchFn, onTraffic: (sent, received) => traffic.push([sent, received]) })

    await sync.push([])

    expect(traffic[0][0]).toBeGreaterThan(0)
    expect(traffic[0][1]).toBe(JSON.stringify({ results: [] }).length)
  })

  it.each([
    ['sans `results`', { protocol: 1 }, (sync: ReturnType<typeof httpTransport>) => sync.push([])],
    ['sans curseur', { upserts: {}, tombstones: [] }, (sync: ReturnType<typeof httpTransport>) => sync.changes('driver', 'c')],
    ['sans entités', { complete: true, cursor: 'c' }, (sync: ReturnType<typeof httpTransport>) => sync.bootstrap('driver')],
  ])('une réponse JSON qui n’est pas celle du protocole vaut `network` : %s', async (_label, body, call) => {
    await expect(call(transport(json(200, body)).sync)).rejects.toMatchObject({ kind: 'network' })
  })
})

describe('délai de reprise', () => {
  it('double à chaque échec, plafonne à cinq minutes, repart à zéro au succès', () => {
    const backoff = new Backoff()

    expect([backoff.fail(), backoff.fail(), backoff.fail()]).toEqual([2000, 4000, 8000])
    for (let i = 0; i < 10; i++) backoff.fail()
    expect(backoff.fail()).toBe(300_000)
    backoff.succeed()
    expect(backoff.fail()).toBe(2000)
  })
})
