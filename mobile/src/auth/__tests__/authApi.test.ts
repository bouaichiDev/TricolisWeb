import { authApi } from '../authApi'

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status })
const device = { deviceUid: 'u', deviceName: 'n', platform: 'android' as const, appVersion: '1' }
const api = (response: Response | Error) => authApi('https://api.test', (async () => {
  if (response instanceof Error) throw response
  return response
}) as unknown as typeof fetch)

describe('l’API de session', () => {
  it.each([
    ['accès fermé', json(403, { code: 'access_revoked' }), 'revoked'],
    ['accès fermé (ancien code du serveur)', json(403, { code: 'mobile_access_revoked' }), 'revoked'],
    ['403 d’un proxy, sans code : temporaire', new Response('<html>Forbidden</html>', { status: 403 }), 'offline'],
    ['403 JSON sans code connu : temporaire', json(403, { message: 'non' }), 'offline'],
    ['périmètre retiré : pas une fin de session', json(403, { code: 'scope_revoked' }), 'offline'],
    ['jeton expiré', json(401, {}), 'unauthorized'],
    ['réseau coupé', new TypeError('Network request failed'), 'offline'],
    ['page de proxy', new Response('<html>not found</html>', { status: 404 }), 'offline'],
  ])('`me` : %s', async (_label, response, expected) => {
    expect(await api(response as Response | Error).me('t')).toBe(expected)
  })

  it('`me`, `login` et `logout` ne restent jamais suspendus à un serveur muet', async () => {
    const seen: AbortSignal[] = []
    const silent = authApi('https://api.test', ((_url: string, init: RequestInit) => {
      seen.push(init.signal as AbortSignal)
      return new Promise(() => undefined)
    }) as unknown as typeof fetch, 5)

    expect(await silent.me('t')).toBe('offline')
    expect(await silent.login({ email: 'a', password: 'b' }, device)).toEqual({ kind: 'offline' })
    await expect(silent.logout('t')).resolves.toBeUndefined()
    expect(seen.every((signal) => signal.aborted)).toBe(true)
  })
})
