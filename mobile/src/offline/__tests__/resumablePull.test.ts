import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { EntityCache } from '../cache'
import { migrate } from '../migrations'
import { CHECKPOINT_MAX_AGE_MS } from '../puller'
import { SyncEngine } from '../syncEngine'
import { openNodeDb } from '../testing/nodeDb'
import { TransportError } from '../transport'
import { PagedServer } from '@/testing/pagedServer'

const SCOPE = 'depot:D1'
const coupure = () => new TransportError('network', 'Serveur injoignable.')

/** 7 colis par pages de 2 : 4 pages. */
async function setup(total = 7, file = ':memory:') {
  const db = openNodeDb(file)
  await migrate(db)
  const server = new PagedServer(total, 2)
  const clock = { now: new Date('2026-11-03T08:00:00.000Z') }
  const engine = new SyncEngine({ db, transport: server, scopes: () => [SCOPE], now: () => clock.now })
  const cache = new EntityCache(db)
  const ids = async () => (await cache.inScope('package', SCOPE)).map((row) => row.id)
  const checkpoint = () => db.first<{ generation: number; next_token: string; first_cursor: string }>('SELECT generation, next_token, first_cursor FROM bootstrap_checkpoints WHERE scope = ?', [SCOPE])
  const cursor = async () => (await db.first<{ cursor: string | null }>('SELECT cursor FROM sync_state WHERE scope = ?', [SCOPE]))?.cursor ?? null
  /** Coupe le réseau quand `pages` pages ont été servies, une fois. */
  const cutAfter = (pages: number) => {
    let done = false
    server.beforePage = (_after, served) => {
      if (done || served !== pages) return
      done = true
      throw coupure()
    }
  }
  return { db, server, clock, engine, cache, ids, checkpoint, cursor, cutAfter }
}

describe('premier téléchargement interrompu', () => {
  it('reprend au jeton suivant, sans redemander une page, et ne garde que le curseur de la première', async () => {
    const { server, engine, ids, checkpoint, cursor, cutAfter } = await setup()
    cutAfter(2)

    expect((await engine.run()).error).toBe('network')

    expect(await ids()).toEqual(['P0000000', 'P0000001', 'P0000002', 'P0000003'])
    expect(await checkpoint()).toEqual({ generation: 1, next_token: 'k:P0000003', first_cursor: 'c7' })
    expect(await cursor()).toBeNull()

    server.write({ id: 'P0000099', version: 1 })
    expect((await engine.run()).error).toBeNull()

    expect(server.served).toEqual([null, 'k:P0000001', 'k:P0000003', 'k:P0000005'])
    expect(await cursor()).toBe('c7')
    expect(await checkpoint()).toBeNull()
    expect((await ids()).length).toBe(8)
  })

  it('un 429 reprend de même, au jeton suivant', async () => {
    const { server, engine, checkpoint } = await setup()
    let once = true
    server.beforePage = (_after, served) => {
      if (served === 1 && once) {
        once = false
        throw new TransportError('server', 'HTTP 429', 'rate_limited')
      }
    }

    expect((await engine.run()).error).toBe('server')
    expect(await checkpoint()).toMatchObject({ next_token: 'k:P0000001' })

    await engine.run()
    expect(server.served).toEqual([null, 'k:P0000001', 'k:P0000003', 'k:P0000005'])
  })

  it('survit au redémarrage de l’application : une nouvelle instance sur la même base reprend, sans repartir de la page 1', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'tricolis-reprise-')), 'device.db')
    const first = await setup(7, file)
    first.cutAfter(2)
    await first.engine.run()
    first.db.close()
    const db = openNodeDb(file)
    await migrate(db)
    const engine = new SyncEngine({ db, transport: first.server, scopes: () => [SCOPE], now: () => first.clock.now })
    expect((await engine.run()).error).toBeNull()

    expect(first.server.served).toEqual([null, 'k:P0000001', 'k:P0000003', 'k:P0000005'])
    expect(await db.first<{ total: number }>('SELECT COUNT(*) AS total FROM entities WHERE type = ?', ['package'])).toEqual({ total: 7 })
    db.close()
  })

  it('le point de reprise est écrit avec sa page : une page non confirmée (arrêt dans la transaction) se redemande, rien d’autre', async () => {
    const { db, server, checkpoint, clock } = await setup()
    let writes = 0
    const dying = {
      ...db,
      transaction: <T,>(work: Parameters<typeof db.transaction<T>>[0]) => db.transaction<T>(async (tx) => {
        const result = await work(tx)
        if (++writes === 2) throw new Error('application tuée')
        return result
      }),
    }
    await expect(new SyncEngine({ db: dying, transport: server, scopes: () => [SCOPE], now: () => clock.now }).run()).rejects.toThrow('tuée')
    expect(await checkpoint()).toMatchObject({ next_token: 'k:P0000001' })

    await new SyncEngine({ db, transport: server, scopes: () => [SCOPE], now: () => clock.now }).run()
    expect(server.served).toEqual([null, 'k:P0000001', 'k:P0000001', 'k:P0000003', 'k:P0000005'])
  })

  it('une page qui se dit incomplète sans suite ne casse pas la reprise : rien n’est écrit, le jeton reste', async () => {
    const { db, server, checkpoint, clock } = await setup()
    server.bootstrap = async () => ({ referentials: null, entities: {}, complete: false, next: null, cursor: 'c' })
    const engine = new SyncEngine({ db, scopes: () => [SCOPE], now: () => clock.now, transport: server })

    expect((await engine.run()).error).toBe('server')
    expect(await checkpoint()).toBeNull()
  })
})

describe('reprise abandonnée', () => {
  it('au-delà de 24 h : nouveau téléchargement, nouvelle génération, le balayage reste juste', async () => {
    const { server, engine, clock, checkpoint, ids, cutAfter } = await setup()
    cutAfter(2)
    await engine.run()
    server.remove('P0000000')

    clock.now = new Date(clock.now.getTime() + CHECKPOINT_MAX_AGE_MS)
    await engine.run()

    expect(server.served.slice(2, 3)).toEqual([null])
    expect(await checkpoint()).toBeNull()
    expect(await ids()).toEqual(server.ids())
  })

  it('juste avant 24 h : encore repris', async () => {
    const { server, engine, clock, cutAfter } = await setup()
    cutAfter(2)
    await engine.run()

    clock.now = new Date(clock.now.getTime() + CHECKPOINT_MAX_AGE_MS - 1)
    await engine.run()

    expect(server.served.filter((token) => token === null)).toHaveLength(1)
  })

  it.each([['422', 'invalid'], ['410', 'resync']] as const)('un %s sur le jeton : nouveau téléchargement depuis la page 1, le balayage reste juste', async (_status, kind) => {
    const { server, engine, ids, checkpoint, cutAfter } = await setup()
    cutAfter(2)
    await engine.run()
    server.remove('P0000000')
    let once = true
    server.beforePage = (after) => {
      if (after !== null && once) {
        once = false
        throw new TransportError(kind, 'jeton refusé')
      }
    }

    expect((await engine.run()).error).toBeNull()

    expect(server.served.slice(2, 3)).toEqual([null])
    expect(await checkpoint()).toBeNull()
    expect(await ids()).toEqual(server.ids())
  })
})

describe('le point de reprise s’efface', () => {
  async function interrupted() {
    const context = await setup()
    context.cutAfter(2)
    await context.engine.run()
    expect(await context.checkpoint()).not.toBeNull()
    return context
  }

  it('au changement de compte', async () => {
    const { db, cache, checkpoint } = await interrupted()
    await db.transaction((tx) => cache.clear(tx))
    expect(await checkpoint()).toBeNull()
  })

  it('à la perte du périmètre (`scope_revoked`)', async () => {
    const { server, engine, checkpoint, ids } = await interrupted()
    server.beforePage = () => { throw new TransportError('scope', 'Périmètre retiré.') }

    await engine.run()

    expect(await checkpoint()).toBeNull()
    expect(await ids()).toEqual([])
  })

  it('quand le périmètre n’est plus demandé, même sans ligne encore en cache', async () => {
    const { db, server, clock, checkpoint } = await setup()
    await db.run("INSERT INTO bootstrap_checkpoints (scope, generation, next_token, first_cursor, started_at) VALUES (?, 1, 'k:x', 'c1', ?)", [SCOPE, clock.now.toISOString()])

    await new SyncEngine({ db, transport: server, scopes: () => ['driver'], now: () => clock.now }).run()

    expect(await checkpoint()).toBeNull()
  })
})
