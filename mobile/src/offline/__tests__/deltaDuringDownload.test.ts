import { EntityCache } from '../cache'
import { migrate } from '../migrations'
import { REBOOTSTRAP_DAYS, REFRESH_SLICE_MS } from '../puller'
import { SyncEngine } from '../syncEngine'
import { openNodeDb } from '../testing/nodeDb'
import { TransportError } from '../transport'
import { PagedServer } from '@/testing/pagedServer'

const SCOPE = 'depot:D1'
const DAY = 86_400_000
const id = (n: number) => `P${String(n).padStart(7, '0')}`

/**
 * Un périmètre téléchargé, sept jours plus tard : le retéléchargement périodique
 * s'interrompt après `pages` pages, et le delta continue aux passages suivants.
 */
async function periodic(pages: number, total = 7) {
  const db = openNodeDb()
  await migrate(db)
  const server = new PagedServer(total, 2)
  const clock = { now: new Date('2026-11-03T08:00:00.000Z') }
  const engine = new SyncEngine({ db, transport: server, scopes: () => [SCOPE], now: () => clock.now })
  const cache = new EntityCache(db)
  await engine.run()
  server.served.length = 0
  clock.now = new Date(clock.now.getTime() + REBOOTSTRAP_DAYS * DAY)

  let done = false
  server.beforePage = (_after, served) => {
    if (done || served !== pages) return
    done = true
    throw new TransportError('server', 'HTTP 503')
  }
  // Le delta passe, la coupure n'arrête pas le passage.
  expect((await engine.run()).error).toBeNull()
  const version = async (n: number) => (await cache.get<{ id: string; version: number }>('package', id(n), SCOPE))?.version ?? null
  const checkpoint = () => db.first<{ next_token: string }>('SELECT next_token FROM bootstrap_checkpoints WHERE scope = ?', [SCOPE])
  const firstCursor = (await db.first<{ first_cursor: string }>('SELECT first_cursor FROM bootstrap_checkpoints WHERE scope = ?', [SCOPE]))?.first_cursor
  return { db, server, clock, engine, cache, version, checkpoint, firstCursor, ids: async () => (await cache.inScope('package', SCOPE)).map((row) => row.id) }
}

describe('le delta continue pendant un retéléchargement périodique', () => {
  it('à chaque passage le delta d’abord, puis le téléchargement reprend au jeton suivant', async () => {
    const { server, engine, checkpoint } = await periodic(1)
    expect(await checkpoint()).toMatchObject({ next_token: `k:${id(1)}` })
    const before = server.changesCalls

    server.touch(id(0))
    expect((await engine.run()).error).toBeNull()

    expect(server.changesCalls).toBe(before + 1)
    expect(server.served).toEqual([null, `k:${id(1)}`, `k:${id(3)}`, `k:${id(5)}`])
    expect(await checkpoint()).toBeNull()
  })

  it('une ligne déjà servie, puis mise à jour par delta, n’est pas balayée à la dernière page : elle reste, à jour, sans attendre', async () => {
    const { server, engine, version, ids, checkpoint } = await periodic(2)
    server.touch(id(0))
    server.beforePage = () => { throw new TransportError('server', 'HTTP 503') }
    await engine.run()
    expect(await version(0)).toBe(2)

    // Le passage qui clôt le téléchargement : son delta n'a plus rien à dire de cette ligne, le balayage suit.
    server.beforePage = null
    await engine.run()

    expect(await checkpoint()).toBeNull()
    expect(await version(0)).toBe(2)
    expect(await ids()).toEqual(server.ids())
  })

  it('une ligne nouvelle, reçue seulement par delta (sa clé est avant le jeton), n’est pas balayée', async () => {
    const { server, engine, ids } = await periodic(2)
    // Une clé déjà dépassée : aucune page ne la servira, le delta seul l'apporte.
    server.write({ id: 'P0000000-bis', version: 1 })

    expect((await engine.run()).error).toBeNull()

    expect(await ids()).toContain('P0000000-bis')
    expect(await ids()).toEqual(server.ids())
  })

  it('une page plus ancienne que le delta peut écraser une ligne un instant : le passage suivant la corrige, depuis le curseur de la première page', async () => {
    const { server, engine, version, checkpoint } = await periodic(2)
    const token = (await checkpoint())?.next_token as string
    // La page est lue avant l'écriture, mais son traitement arrive après le delta (autre contexte JS, réponse retardée).
    const stale = await new PagedServer(7, 2).bootstrap(SCOPE, token)
    server.touch(id(4))
    server.touch(id(4))
    const original = server.bootstrap.bind(server)
    server.bootstrap = async (scope, after) => ((after === token) ? { ...stale, cursor: 'c-ignoré' } : original(scope, after))

    await engine.run()
    expect(await version(4)).toBe(1)
    expect(await checkpoint()).toBeNull()

    await engine.run()
    expect(await version(4)).toBe(3)
  })

  it('le curseur retenu reste celui de la première page, même si le delta est allé plus loin entre-temps', async () => {
    const { db, server, engine, firstCursor } = await periodic(2)
    server.touch(id(0))

    await engine.run()

    expect(await db.first('SELECT cursor FROM sync_state WHERE scope = ?', [SCOPE])).toEqual({ cursor: firstCursor })
    expect(firstCursor).not.toBe(`c8`)
  })

  it('une ligne supprimée pendant le téléchargement : la pierre tombale passe, et aucune page ne la ressuscite', async () => {
    const { server, engine, ids } = await periodic(2)
    server.remove(id(0))
    server.remove(id(5))

    await engine.run()

    expect(await ids()).toEqual(server.ids())
    expect(await ids()).not.toContain(id(5))
  })

  it('une ligne que le serveur ne sert plus part à la dernière page, comme un téléchargement ordinaire', async () => {
    const { server, engine, ids } = await periodic(2)
    server.forget(id(5))

    await engine.run()

    expect(await ids()).toEqual(server.ids())
  })

  it('un instantané reçu par delta pendant le téléchargement n’est pas balayé', async () => {
    const { server, engine, cache } = await periodic(2)
    const original = server.changes.bind(server)
    server.changes = async (scope, since) => ({ ...(await original(scope, since)), upserts: { stockLocations: [{ id: 'L2', code: 'B-01' }] } })

    await engine.run()

    expect((await cache.inScope('stock_location', SCOPE)).map((row) => row.id)).toEqual(['L2'])
  })

  it('le téléchargement périodique rend la main après une tranche : les nouveautés passent, et il reprend', async () => {
    const { server, engine, clock, checkpoint } = await periodic(1)
    const original = server.afterPage
    server.afterPage = (served) => {
      original?.(served)
      clock.now = new Date(clock.now.getTime() + REFRESH_SLICE_MS)
    }

    await engine.run()

    expect(server.served).toEqual([null, `k:${id(1)}`])
    expect(await checkpoint()).toMatchObject({ next_token: `k:${id(3)}` })

    await engine.run()
    await engine.run()
    expect(await checkpoint()).toBeNull()
  })
})

describe('un téléchargement commencé sur un curseur refusé', () => {
  it('s’il est interrompu et que le delta remarche ensuite, il reprend quand même, sans attendre sept jours', async () => {
    const db = openNodeDb()
    await migrate(db)
    const server = new PagedServer(7, 2)
    const engine = new SyncEngine({ db, transport: server, scopes: () => [SCOPE], now: () => new Date('2026-11-03T08:00:00.000Z') })
    await engine.run()
    server.served.length = 0

    const original = server.changes.bind(server)
    let refused = false
    server.changes = async (scope, since) => {
      if (refused) return original(scope, since)
      refused = true
      throw new TransportError('invalid', 'HTTP 422')
    }
    server.beforePage = (_after, served) => {
      if (served === 2) throw new TransportError('server', 'HTTP 503')
    }
    expect((await engine.run()).error).toBe('server')

    server.beforePage = null
    expect((await engine.run()).error).toBeNull()

    expect(server.served).toEqual([null, `k:${id(1)}`, `k:${id(3)}`, `k:${id(5)}`])
    expect(await db.first('SELECT COUNT(*) AS total FROM bootstrap_checkpoints')).toEqual({ total: 0 })
  })
})
