import { EntityCache } from '../cache'
import { MediaStore } from '../media'
import { migrate } from '../migrations'
import { Outbox } from '../outbox'
import { REBOOTSTRAP_DAYS } from '../puller'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { openNodeDb } from '../testing/nodeDb'

const SCOPE = 'depot:D1'
const DAY = 86_400_000

async function setup(scopes = [SCOPE]) {
  const db = openNodeDb()
  await migrate(db)
  const server = new FakeServer()
  const clock = { now: new Date('2026-11-01T08:00:00Z') }
  const engine = new SyncEngine({ db, transport: server, scopes: () => scopes, now: () => clock.now })
  return { db, server, engine, clock, cache: new EntityCache(db), outbox: new Outbox(db, () => clock.now), media: new MediaStore(db) }
}

const ids = async (cache: EntityCache, type: string) => (await cache.list(type, '%')).map((row) => row.id)

describe('empreinte d’instantané', () => {
  const snapshot = { tours: [{ id: 'T1' }], tourPackages: [{ id: 'L1', tourId: 'T1' }], stockLocations: [{ id: 'L' }], tourReturns: [{ id: 'R' }], driverActivities: [{ id: 'A' }], tourStops: [{ id: 'S', tourId: 'T1' }] }

  it('renvoie l’empreinte du périmètre et garde ses instantanés quand ils n’ont pas changé', async () => {
    const { server, engine, cache } = await setup()
    server.catalog.set(SCOPE, snapshot)
    server.snapshotEtag = 'E1'
    await engine.run()
    expect(server.changesCalls).toEqual([])

    await engine.run()
    await engine.run()

    expect(server.changesCalls.map((call) => call.etag)).toEqual([null, 'E1'])
    expect(await ids(cache, 'tour_package')).toEqual(['L1'])
    expect(await ids(cache, 'stock_location')).toEqual(['L'])
    expect(await ids(cache, 'tour_return')).toEqual(['R'])
    expect(await ids(cache, 'driver_activity')).toEqual(['A'])
    expect(await ids(cache, 'tour_stop')).toEqual(['S'])
  })

  it('omis ne veut jamais dire vide, même si le serveur envoie quand même des listes vides', async () => {
    const { db, cache } = await setup()
    await db.transaction((tx) => cache.applyRows(tx, snapshot, SCOPE))

    const rows = cache.withoutSnapshots({ tours: [], tourPackages: [], stockLocations: [], receptions: [{ id: 'R1' }], packages: [{ id: 'K1' }] })

    expect(Object.keys(rows)).toEqual(['receptions', 'packages'])
  })

  it('un instantané changé remplace le précédent, et l’empreinte suit', async () => {
    const { server, engine, cache, db } = await setup()
    server.catalog.set(SCOPE, snapshot)
    server.snapshotEtag = 'E1'
    await engine.run()
    await engine.run()

    server.catalog.set(SCOPE, { ...snapshot, tours: [{ id: 'T2' }], tourPackages: [] })
    server.snapshotEtag = 'E2'
    await engine.run()

    expect(await ids(cache, 'tour')).toEqual(['T2'])
    expect(await ids(cache, 'tour_package')).toEqual([])
    expect(await db.first('SELECT etag FROM sync_state WHERE scope = ?', [SCOPE])).toEqual({ etag: 'E2' })
  })
})

describe('resynchronisation : retirer ce que le serveur n’a plus servi', () => {
  it('410 : nouveau téléchargement, les lignes plus servies partent, jamais la file ni les médias', async () => {
    const { server, engine, cache, outbox, media, db } = await setup()
    server.catalog.set(SCOPE, { packages: [{ id: 'K1' }, { id: 'K2' }], receptions: [{ id: 'R1' }], receptionPackages: [{ id: 'P1', receptionId: 'R1' }] })
    await engine.run()
    const pending = await outbox.enqueue(undefined, { type: 'package.store', target: { type: 'package', id: 'K2' }, payload: {} })
    await media.add(undefined, { sha256: 'sha', path: 'p', operationId: pending })
    await db.run("UPDATE media SET status = 'uploaded'")
    server.refuseAll = true

    server.catalog.set(SCOPE, { packages: [{ id: 'K1' }] })
    server.resyncRequired.add(SCOPE)
    await engine.run()

    expect(await ids(cache, 'package')).toEqual(['K1'])
    expect(await ids(cache, 'reception')).toEqual([])
    expect(await ids(cache, 'reception_package')).toEqual([])
    expect(await outbox.counts()).toMatchObject({ pending: 1 })
    expect(await db.first('SELECT COUNT(*) AS c FROM media')).toEqual({ c: 1 })
  })

  it('un téléchargement interrompu ne retire rien, et le suivant y parvient', async () => {
    const { server, engine, cache } = await setup()
    server.catalog.set(SCOPE, { packages: [{ id: 'K1' }, { id: 'K2' }] })
    await engine.run()

    server.bootstrapPages = [{ packages: [{ id: 'K1' }] }, { packages: [] }]
    server.resyncRequired.add(SCOPE)
    server.failBootstrapPage = 1
    expect((await engine.run()).error).toBe('network')
    expect(await ids(cache, 'package')).toEqual(['K1', 'K2'])

    await engine.run()
    expect(await ids(cache, 'package')).toEqual(['K1'])
  })

  it('n’efface que le périmètre téléchargé', async () => {
    const { server, engine, cache } = await setup([SCOPE, 'driver'])
    server.catalog.set(SCOPE, { packages: [{ id: 'K1' }] })
    server.catalog.set('driver', { tours: [{ id: 'T1' }] })
    await engine.run()

    server.catalog.set(SCOPE, {})
    server.resyncRequired.add(SCOPE)
    await engine.run()

    expect(await ids(cache, 'package')).toEqual([])
    expect(await ids(cache, 'tour')).toEqual(['T1'])
  })

  it('un curseur refusé (422) repart aussi avec retrait', async () => {
    const { server, engine, cache } = await setup()
    server.catalog.set(SCOPE, { packages: [{ id: 'K1' }, { id: 'K2' }] })
    await engine.run()

    server.catalog.set(SCOPE, { packages: [{ id: 'K2' }] })
    server.failNext = 'invalid'
    await engine.run()

    expect(await ids(cache, 'package')).toEqual(['K2'])
  })

  it('tous les 7 jours en ligne, un nouveau téléchargement fait converger les fantômes', async () => {
    const { server, engine, cache, clock } = await setup()
    server.catalog.set(SCOPE, { packages: [{ id: 'K1' }, { id: 'FANTOME' }] })
    await engine.run()

    server.catalog.set(SCOPE, { packages: [{ id: 'K1' }] })
    clock.now = new Date(clock.now.getTime() + (REBOOTSTRAP_DAYS - 1) * DAY)
    await engine.run()
    expect(await ids(cache, 'package')).toEqual(['FANTOME', 'K1'])

    clock.now = new Date(clock.now.getTime() + 2 * DAY)
    await engine.run()
    expect(await ids(cache, 'package')).toEqual(['K1'])
    expect(server.bootstrapCalls).toBe(2)
  })
})

describe('entretien en fin de passage', () => {
  it('purge les opérations acceptées anciennes après une réception réussie, pas après une panne', async () => {
    const { server, engine, outbox, clock } = await setup()
    const id = await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    await outbox.record([{ operationId: id, result: 'accepted' }])
    clock.now = new Date(clock.now.getTime() + 8 * DAY)

    await engine.run() // Le téléchargement réussit : le cache est à jour, la purge passe.
    expect(await outbox.counts()).toMatchObject({ accepted: 0 })

    const other = await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    await outbox.record([{ operationId: other, result: 'accepted' }])
    clock.now = new Date(clock.now.getTime() + 8 * DAY)
    server.failNext = 'network'
    await engine.run()
    expect(await outbox.counts()).toMatchObject({ accepted: 1 })
  })
})
