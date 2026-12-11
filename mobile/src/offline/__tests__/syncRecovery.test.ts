import { EntityCache } from '../cache'
import { migrate } from '../migrations'
import { Outbox } from '../outbox'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { openNodeDb } from '../testing/nodeDb'

const NOW = new Date('2026-10-31T12:00:00Z')

async function setup(scopes = ['depot:A']) {
  const db = openNodeDb()
  await migrate(db)
  const server = new FakeServer()
  const current = { scopes }
  const engine = new SyncEngine({ db, transport: server, scopes: () => current.scopes, now: () => NOW })
  return { db, server, engine, current, outbox: new Outbox(db, () => NOW), cache: new EntityCache(db) }
}

const reception = (id: string, extra: Record<string, unknown> = {}) => ({ id, displayNumber: id, closedAt: null, ...extra })
const pkg = (id: string, receptionId: string) => ({ id, receptionId, barcode: id })

describe('reprises du moteur après la relecture', () => {
  it('une tombstone n’efface que dans son périmètre', async () => {
    const { db, server, engine, current, cache } = await setup(['depot:A', 'depot:B'])
    server.entities = { receptions: [reception('R1')] }
    await engine.run()
    // Le faux serveur sert R1 aux deux dépôts : on ne garde que la copie de A.
    await db.run("DELETE FROM entities WHERE scope = 'depot:B'")

    // Le faux serveur sert le même flux à tous : la tombstone part au premier périmètre tiré, B.
    current.scopes = ['depot:B', 'depot:A']
    server.entities = {}
    server.tombstones = [{ type: 'reception', id: 'R1' }]
    await engine.run()

    expect(await cache.get('reception', 'R1', '%')).not.toBeNull()
  })

  it('une réception reçue remplace la liste de ses colis', async () => {
    const { server, engine, cache } = await setup()
    server.entities = { receptions: [reception('R1')], receptionPackages: [pkg('P1', 'R1'), pkg('P2', 'R1')] }
    await engine.run()

    server.entities = { receptions: [reception('R1')], receptionPackages: [pkg('P3', 'R1')] }
    await engine.run()

    expect((await cache.list('reception_package', '%', 'R1')).map((row) => row.id)).toEqual(['P3'])
  })

  it('retire les réceptions clôturées hors de la fenêtre servie, et range les référentiels reçus', async () => {
    const { server, engine, cache } = await setup()
    server.settings = { receptionWindowDays: 7 }
    server.entities = {
      receptions: [reception('OLD', { closedAt: '2026-10-20T10:00:00+02:00' }), reception('NEW', { closedAt: '2026-10-30T10:00:00+01:00' })],
      receptionPackages: [pkg('P-OLD', 'OLD')],
    }

    await engine.run()

    expect(await cache.get('reception', 'OLD', '%')).toBeNull()
    expect(await cache.get('reception_package', 'P-OLD', '%')).toBeNull()
    expect(await cache.get('reception', 'NEW', '%')).not.toBeNull()
    expect((await cache.referential())?.settings).toEqual({ receptionWindowDays: 7 })
  })

  it('efface un dépôt que le compte ne sert plus', async () => {
    const { server, engine, current, cache } = await setup(['depot:A'])
    server.entities = { receptions: [reception('R1')] }
    await engine.run()

    current.scopes = ['depot:B']
    server.entities = {}
    await engine.run()

    expect(await cache.get('reception', 'R1', '%')).toBeNull()
    expect(await cache.scopes()).toEqual(['depot:B'])
  })

  it('remplace les emplacements du dépôt à chaque envoi, et range les colis', async () => {
    const { server, engine, cache } = await setup()
    server.entities = { stockLocations: [{ id: 'L1', code: 'A-01' }, { id: 'L2', code: 'A-02' }], packages: [{ id: 'K1', barcode: 'B-1' }] }
    await engine.run()

    server.entities = { stockLocations: [{ id: 'L2', code: 'A-02' }] }
    await engine.run()
    server.tombstones = [{ type: 'package', id: 'K1' }]
    await engine.run()

    expect((await cache.list('stock_location', '%')).map((row) => row.id)).toEqual(['L2'])
    expect(await cache.get('package', 'K1', '%')).toBeNull()
  })

  it('remplace les tournées et leurs lignes à chaque envoi, quel que soit l’ordre des clés', async () => {
    const { server, engine, cache } = await setup()
    server.entities = { tourPackages: [{ id: 'L1', tourId: 'T1' }, { id: 'L2', tourId: 'T2' }], tours: [{ id: 'T1' }, { id: 'T2' }] }
    await engine.run()

    server.entities = { tourPackages: [{ id: 'L3', tourId: 'T1' }], tours: [{ id: 'T1' }] }
    await engine.run()

    expect((await cache.list('tour', '%')).map((row) => row.id)).toEqual(['T1'])
    expect((await cache.list('tour_package', '%')).map((row) => row.id)).toEqual(['L3'])
  })

  it('isole l’opération d’un lot refusé en bloc, et envoie les autres', async () => {
    const { server, engine, outbox } = await setup()
    await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    const bad = await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    server.invalidFor.add(bad)

    const report = await engine.run()

    expect(report).toMatchObject({ accepted: 2, rejected: 1, error: null })
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 2, rejected: 1 })
  })

  it('repart d’un téléchargement initial quand le curseur est refusé', async () => {
    const { db, server, engine, cache } = await setup()
    await engine.run()
    server.failNext = 'invalid'
    server.entities = { receptions: [reception('R1')] }

    const report = await engine.run()

    expect(report.error).toBeNull()
    expect(await cache.get('reception', 'R1', '%')).not.toBeNull()
    expect(await db.first('SELECT bootstrapped_at FROM sync_state')).not.toBeNull()
  })
})
