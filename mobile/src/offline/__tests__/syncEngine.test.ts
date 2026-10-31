import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EntityCache } from '../cache'
import { migrate, SCHEMA_VERSION } from '../migrations'
import { Outbox } from '../outbox'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { openNodeDb } from '../testing/nodeDb'

const SCOPE = 'depot:D1'

async function setup(file = ':memory:', server = new FakeServer()) {
  const db = openNodeDb(file)
  await migrate(db)
  const outbox = new Outbox(db)
  const engine = new SyncEngine({ db, transport: server, scopes: () => [SCOPE] })
  return { db, outbox, engine, server, cache: new EntityCache(db) }
}

const heartbeat = (outbox: Outbox, extra: Partial<Parameters<Outbox['enqueue']>[1]> = {}) =>
  outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {}, ...extra })

describe('moteur de synchronisation', () => {
  it('envoie 1000 opérations en lots de 200, chacune une seule fois', async () => {
    const { outbox, engine, server } = await setup()
    for (let i = 0; i < 1000; i++) await heartbeat(outbox)

    const report = await engine.run()

    expect(server.pushCalls).toBe(5)
    expect(new Set(server.applied.map((op) => op.operationId)).size).toBe(1000)
    expect(report.accepted).toBe(1000)
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 1000 })
  })

  it('renvoie un lot dont la réponse s’est perdue, sans double application', async () => {
    const { outbox, engine, server } = await setup()
    await heartbeat(outbox)
    await heartbeat(outbox)
    server.failNext = 'lose-response'

    expect((await engine.run()).error).toBe('network')
    expect(await outbox.counts()).toMatchObject({ pending: 2 })

    await engine.run()
    expect(server.applied).toHaveLength(2)
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 2 })
  })

  it('reprend après un arrêt brutal : l’outbox survit au redémarrage', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'tricolis-')), 'app.db')
    const server = new FakeServer()
    const first = await setup(file, server)
    await heartbeat(first.outbox)
    first.db.close()

    const restarted = await setup(file, server)
    await restarted.engine.run()

    expect(server.applied).toHaveLength(1)
  })

  it('garde l’outbox intacte quand le jeton expire ou l’accès est fermé', async () => {
    const { outbox, engine, server } = await setup()
    await heartbeat(outbox)
    server.failNext = 'auth'

    expect((await engine.run()).error).toBe('auth')
    expect(await outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('marque un conflit sans rien écraser, et un rejet de dépendance', async () => {
    const { outbox, engine, server } = await setup()
    const conflicting = await heartbeat(outbox)
    server.conflictFor.add(conflicting)
    await heartbeat(outbox, { dependsOn: [conflicting] })

    await engine.run()

    expect(await outbox.counts()).toMatchObject({ conflict: 1, rejected: 1, pending: 0 })
  })

  it('n’écrit ni l’entité ni l’opération si la transaction échoue', async () => {
    const { db, outbox, cache } = await setup()

    await expect(db.transaction(async (tx) => {
      await cache.put(tx, 'reception', { id: 'R1', status: 'in_progress' }, SCOPE)
      await outbox.enqueue(tx, { type: 'device.heartbeat', payload: {} })
      throw new Error('panne')
    })).rejects.toThrow('panne')

    expect(await outbox.counts()).toMatchObject({ pending: 0 })
    expect(await cache.get('reception', 'R1', '%')).toBeNull()
  })

  it('télécharge le périmètre, puis applique changements et tombstones', async () => {
    const { engine, server, cache, db } = await setup()
    server.entities = { receptions: [{ id: 'R1', status: 'expected' }], receptionPackages: [{ id: 'P1', receptionId: 'R1', barcode: 'B-1' }] }

    await engine.run()
    expect(await cache.get('reception_package', 'P1', '%')).toMatchObject({ barcode: 'B-1' })
    expect(await cache.referential()).toMatchObject({ statuses: [{ code: 'expected' }] })

    server.tombstones = [{ type: 'reception', id: 'R1' }]
    await engine.run()

    expect(await cache.get('reception', 'R1', '%')).toBeNull()
    expect(await cache.get('reception_package', 'P1', '%')).toBeNull()
    expect(await db.first<{ cursor: string }>('SELECT cursor FROM sync_state WHERE scope = ?', [SCOPE])).toEqual({ cursor: 'cursor-2' })
  })

  it('rejoue les migrations sans erreur', async () => {
    const { db } = await setup()

    await expect(migrate(db)).resolves.toBe(SCHEMA_VERSION)
  })
})
