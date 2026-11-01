import { Backoff } from '../backoff'
import { httpTransport } from '../httpTransport'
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
    ['accès fermé', json(403, { code: 'mobile_access_revoked' }), 'revoked'],
    ['périmètre refusé', json(403, { message: 'non' }), 'scope'],
    ['panne serveur', json(503, {}), 'server'],
    ['réseau coupé', new TypeError('Network request failed'), 'network'],
    ['demande refusée', json(422, { message: 'non' }), 'invalid'],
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
