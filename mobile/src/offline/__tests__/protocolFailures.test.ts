import { EntityCache } from '../cache'
import { httpTransport } from '../httpTransport'
import { migrate } from '../migrations'
import { Outbox } from '../outbox'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { openNodeDb } from '../testing/nodeDb'

const SCOPE = 'depot:D1'

async function setup() {
  const db = openNodeDb()
  await migrate(db)
  return { db, outbox: new Outbox(db), cache: new EntityCache(db) }
}

const replying = (status: number, body: string) => (async () => new Response(body, { status })) as unknown as typeof fetch
const transport = (fetchFn: typeof fetch) => httpTransport({ baseUrl: 'http://x', token: async () => 't', fetchFn })
const json = (value: unknown) => JSON.stringify(value)

describe('une réponse qui n’est pas une décision du protocole ne touche à rien', () => {
  it.each([
    ['page 404 d’un proxy', 404, '<html>not found</html>'],
    ['page de maintenance', 503, '<html>maintenance</html>'],
    ['trop de demandes', 429, '{}'],
    ['403 d’un pare-feu', 403, '<html>Forbidden by WAF</html>'],
  ])('%s : la file reste entière et le passage s’arrête en panne temporaire', async (_label, status, body) => {
    const { db, outbox, cache } = await setup()
    for (let i = 0; i < 5; i++) await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    await cache.put(undefined, 'package', { id: 'K1' }, SCOPE)
    await db.run("INSERT INTO sync_state (scope, cursor) VALUES (?, 'abc')", [SCOPE])

    const report = await new SyncEngine({ db, transport: transport(replying(status, body)), scopes: () => [SCOPE] }).run()

    expect(report.error).toBe('server')
    expect(await outbox.counts()).toMatchObject({ pending: 5, rejected: 0 })
    expect(await cache.get('package', 'K1', SCOPE)).not.toBeNull()
    expect(await db.first('SELECT cursor FROM sync_state')).toEqual({ cursor: 'abc' })
  })

  it('une panne sur la seule réception ne perd ni le cache ni le curseur', async () => {
    const { db, cache } = await setup()
    await cache.put(undefined, 'package', { id: 'K1' }, SCOPE)
    await db.run("INSERT INTO sync_state (scope, cursor) VALUES (?, 'abc')", [SCOPE])

    const report = await new SyncEngine({ db, transport: transport(replying(403, '<html>Forbidden by WAF</html>')), scopes: () => [SCOPE] }).run()

    expect(report.error).toBe('server')
    expect(await db.first('SELECT COUNT(*) AS c FROM entities')).toEqual({ c: 1 })
    expect(await db.first('SELECT COUNT(*) AS c FROM sync_state')).toEqual({ c: 1 })
  })
})

describe('les décisions explicites du protocole', () => {
  it('426 : le passage s’arrête, toute la file reste, rien n’est rejeté', async () => {
    const { db, outbox } = await setup()
    for (let i = 0; i < 5; i++) await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    let calls = 0
    const fetchFn = (async () => { calls++; return new Response(json({ code: 'upgrade_required', minProtocol: 2 }), { status: 426 }) }) as unknown as typeof fetch

    const report = await new SyncEngine({ db, transport: transport(fetchFn), scopes: () => [SCOPE] }).run()

    expect(report.error).toBe('upgrade')
    expect(calls).toBe(1)
    expect(await outbox.counts()).toMatchObject({ pending: 5, rejected: 0 })
  })

  it('403 `scope_revoked` efface ce périmètre seulement, jamais la file', async () => {
    const { db, outbox, cache } = await setup()
    await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    await cache.put(undefined, 'package', { id: 'K1' }, SCOPE)
    await cache.put(undefined, 'package', { id: 'K2' }, 'driver')
    await db.run("INSERT INTO sync_state (scope, cursor) VALUES (?, 'abc')", [SCOPE])
    const fetchFn = (async (url: string) => (url.includes('sync/operations')
      ? new Response(json({ results: [] }))
      : new Response(json({ code: 'scope_revoked' }), { status: 403 }))) as unknown as typeof fetch

    await new SyncEngine({ db, transport: transport(fetchFn), scopes: () => [SCOPE, 'driver'] }).run()

    expect(await cache.get('package', 'K1', SCOPE)).toBeNull()
    expect(await outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('un périmètre tout juste refusé au téléchargement est aussi effacé', async () => {
    const { db, cache } = await setup()
    const server = new FakeServer()
    await cache.put(undefined, 'package', { id: 'K1' }, SCOPE)
    server.failNext = 'scope'

    const report = await new SyncEngine({ db, transport: server, scopes: () => [SCOPE] }).run()

    expect(report.error).toBeNull()
    expect(await cache.get('package', 'K1', SCOPE)).toBeNull()
  })

  it('une réponse sans résultat pour une opération arrête le passage au lieu de boucler', async () => {
    const { db, outbox } = await setup()
    await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    let calls = 0
    const fetchFn = (async (url: string) => {
      if (url.includes('sync/operations')) calls++
      return new Response(json({ results: [] }))
    }) as unknown as typeof fetch

    const report = await new SyncEngine({ db, transport: transport(fetchFn), scopes: () => [] }).run()

    expect(calls).toBe(1)
    expect(report.retried).toBe(1)
    expect(await outbox.counts()).toMatchObject({ pending: 1 })
  })
})

describe('périmètres vides', () => {
  it('une session pas encore connue (aucun périmètre) n’efface rien', async () => {
    const { db, cache } = await setup()
    await cache.put(undefined, 'package', { id: 'K1' }, SCOPE)

    await new SyncEngine({ db, transport: new FakeServer(), scopes: () => [] }).run()

    expect(await cache.get('package', 'K1', SCOPE)).not.toBeNull()
  })
})
