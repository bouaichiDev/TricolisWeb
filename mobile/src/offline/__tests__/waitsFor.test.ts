import { httpTransport } from '../httpTransport'
import { migrate, SCHEMA_VERSION } from '../migrations'
import { MAX_RETRIES, Outbox } from '../outbox'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { openNodeDb } from '../testing/nodeDb'

async function setup() {
  const db = openNodeDb()
  await migrate(db)
  const server = new FakeServer()
  return { db, server, engine: new SyncEngine({ db, transport: server, scopes: () => [] }), outbox: new Outbox(db) }
}

const heartbeat = { type: 'device.heartbeat', payload: {} }

describe('waitsFor : l’ordre, sans lier les résultats', () => {
  it('part avec l’opération et ne fait pas tomber celle qui attend quand la première est refusée', async () => {
    const { server, engine, outbox } = await setup()
    const first = await outbox.enqueue(undefined, heartbeat)
    const second = await outbox.enqueue(undefined, { ...heartbeat, waitsFor: [first] })
    server.rejectFor.add(first)

    expect((await outbox.nextBatch(5))[1]).toMatchObject({ operationId: second, dependsOn: [], waitsFor: [first] })
    await engine.run()

    expect(await outbox.counts()).toMatchObject({ pending: 0, rejected: 1, accepted: 1 })
    expect(server.applied.map((operation) => operation.operationId)).toEqual([second])
  })

  it('ne cite plus à l’envoi une opération abandonnée sur l’appareil : elle n’arrivera jamais au serveur', async () => {
    const { server, engine, outbox } = await setup()
    const lost = await outbox.enqueue(undefined, heartbeat)
    const waiting = await outbox.enqueue(undefined, { ...heartbeat, waitsFor: [lost] })

    await outbox.record([{ operationId: lost, result: 'rejected', code: 'too_many_retries' }])

    expect((await outbox.nextBatch(5))[0]).toMatchObject({ operationId: waiting, waitsFor: [] })
    await engine.run()
    expect(server.applied.map((operation) => operation.operationId)).toEqual([waiting])
  })

  it('attend le média de l’opération qu’elle attend, sans compter de tentative', async () => {
    const { db, outbox } = await setup()
    const photo = await outbox.enqueue(undefined, heartbeat)
    await db.run("INSERT INTO media (sha256, path, operation_id, status) VALUES ('x', 'file:///x.jpg', ?, 'pending')", [photo])
    await outbox.enqueue(undefined, { ...heartbeat, waitsFor: [photo] })

    expect(await outbox.nextBatch(5)).toEqual([])
  })

  it('`dependency_pending` compte dans les tentatives : au-delà, elle passe à l’écart sans être rejetée', async () => {
    const { outbox } = await setup()
    const id = await outbox.enqueue(undefined, { ...heartbeat, waitsFor: ['inconnue'] })

    for (let i = 0; i < MAX_RETRIES - 1; i++) await outbox.record([{ operationId: id, result: 'retry', code: 'dependency_pending' }])
    expect(await outbox.nextBatch(5)).toHaveLength(1)

    await outbox.record([{ operationId: id, result: 'retry', code: 'dependency_pending' }])
    expect(await outbox.nextBatch(5)).toEqual([])
    expect(await outbox.counts()).toMatchObject({ pending: 1, rejected: 0 })
  })
})

describe('lot refusé en bloc, renvoyé opération par opération', () => {
  it('s’arrête au premier `retry` : le reste est retenu, sans envoi ni tentative comptée', async () => {
    const { db, server, engine, outbox } = await setup()
    const invalid = await outbox.enqueue(undefined, heartbeat)
    const orphan = await outbox.enqueue(undefined, { ...heartbeat, dependsOn: ['pas-encore-arrivee'] })
    const after = await outbox.enqueue(undefined, heartbeat)
    const last = await outbox.enqueue(undefined, heartbeat)
    server.invalidFor.add(invalid)

    const report = await engine.run()

    // Le lot entier, puis `invalid` et `orphan` seuls : ni `after` ni `last` ne partent.
    expect(server.pushCalls).toBe(3)
    expect(server.applied).toEqual([])
    expect(report).toMatchObject({ rejected: 1, retried: 3 })
    const attempts = async (id: string) => (await db.first<{ attempts: number }>('SELECT attempts FROM outbox WHERE operation_id = ?', [id]))!.attempts
    expect([await attempts(orphan), await attempts(after), await attempts(last)]).toEqual([1, 0, 0])
    expect(await outbox.counts()).toMatchObject({ pending: 3, rejected: 1 })
  })

  it('tenir la suite ne la perd pas : elle part au passage suivant', async () => {
    const { server, engine, outbox } = await setup()
    const invalid = await outbox.enqueue(undefined, heartbeat)
    const end = await outbox.enqueue(undefined, { ...heartbeat, dependsOn: [invalid] })
    const next = await outbox.enqueue(undefined, { ...heartbeat, waitsFor: [end] })
    server.invalidFor.add(invalid)

    await engine.run()
    // La fin dépendait de l'opération fautive, jamais connue du serveur : rejetée sur l'appareil.
    expect((await outbox.journal()).find((entry) => entry.operationId === end)?.status).toBe('rejected')

    await engine.run()
    expect(server.applied.map((operation) => operation.operationId)).toEqual([next])
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 1, rejected: 2 })
  })
})

describe('sentAtDevice', () => {
  it('part sur chaque POST, renvois opération par opération compris', async () => {
    const { db, outbox } = await setup()
    await outbox.enqueue(undefined, heartbeat)
    await outbox.enqueue(undefined, heartbeat)
    const bodies: { sentAtDevice?: string; operations: { operationId: string }[] }[] = []
    const fetchFn = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as (typeof bodies)[number]
      bodies.push(body)
      if (body.operations.length > 1) return new Response(JSON.stringify({ message: 'non', errors: { operations: ['non'] } }), { status: 422 })
      return new Response(JSON.stringify({ results: [{ operationId: body.operations[0].operationId, result: 'accepted' }] }), { status: 200 })
    }) as unknown as typeof fetch
    let second = 0
    const now = () => new Date(Date.UTC(2026, 10, 4, 8, 0, second++))
    const transport = httpTransport({ baseUrl: 'https://api.test', token: async () => 'jeton', fetchFn, now })

    await new SyncEngine({ db, transport, scopes: () => [] }).run()

    expect(bodies.map((body) => body.sentAtDevice)).toEqual(['2026-11-04T08:00:00.000Z', '2026-11-04T08:00:01.000Z', '2026-11-04T08:00:02.000Z'])
  })
})

describe('migration de l’outbox', () => {
  it('ajoute `waits_for` sans toucher aux opérations déjà écrites', async () => {
    const db = openNodeDb()
    await migrate(db)
    await db.exec(`DROP INDEX outbox_target; ALTER TABLE outbox DROP COLUMN context; ALTER TABLE outbox DROP COLUMN retry_since; ALTER TABLE sync_state DROP COLUMN etag;
      ALTER TABLE entities DROP COLUMN generation; ALTER TABLE outbox DROP COLUMN waits_for; ALTER TABLE media DROP COLUMN failures; ALTER TABLE media DROP COLUMN next_attempt_at; PRAGMA user_version = 3;`)
    await db.run(`INSERT INTO outbox (operation_id, type, payload, depends_on, occurred_at, updated_at) VALUES ('ancienne', 'device.heartbeat', '{}', '["a"]', '2026-11-01', '2026-11-01')`)

    await expect(migrate(db)).resolves.toBe(SCHEMA_VERSION)

    expect((await new Outbox(db).nextBatch(1))[0]).toMatchObject({ operationId: 'ancienne', dependsOn: ['a'], waitsFor: [] })
  })
})
