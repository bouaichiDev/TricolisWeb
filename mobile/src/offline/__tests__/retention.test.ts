import { Diagnostics } from '../diagnostics'
import { DEFAULT_RETENTION, retentionOf } from '../retention'
import { Settings } from '../settings'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { engineFixture, SHA } from '@/testing/engineFixture'

const DAY = 86_400_000

async function setup(retention?: unknown) {
  const clock = { now: new Date('2026-11-03T08:00:00.000Z') }
  const context = await engineFixture(() => clock.now)
  const server = new FakeServer()
  server.settings = retention === undefined ? {} : { retention }
  const deleted: string[] = []
  const blocked = new Set<string>()
  const diagnostics = new Diagnostics(context.db, new Settings(context.db), () => clock.now)
  const engine = new SyncEngine({
    db: context.db, transport: server, scopes: () => ['driver'], now: () => clock.now, diagnostics,
    deleteFile: async (path) => {
      if (blocked.has(path)) throw new Error('verrouillé')
      deleted.push(path)
    },
  })
  const advance = (days: number) => { clock.now = new Date(clock.now.getTime() + days * DAY) }
  const operation = async (status: 'accepted' | 'rejected' | 'conflict' | 'resolved' | 'pending', file?: number) => {
    const id = await context.outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
    if (file !== undefined) await context.media.add(undefined, { sha256: SHA(file), path: `f${file}`, operationId: id })
    if (status === 'pending') return id
    await context.outbox.record([{ operationId: id, result: status === 'resolved' ? 'conflict' : status, code: status === 'accepted' ? undefined : 'x' }])
    if (status === 'resolved') await context.outbox.resolve(undefined, id)
    return id
  }
  const mediaStatus = async (file: number) => (await context.db.first<{ status: string }>('SELECT status FROM media WHERE sha256 = ?', [SHA(file)]))?.status
  return { ...context, server, engine, advance, operation, deleted, blocked, diagnostics, mediaStatus }
}

describe('réglages de rétention', () => {
  it('lus dans les référentiels, valeurs par défaut si absents ou invalides', () => {
    expect(DEFAULT_RETENTION).toEqual({ acceptedDays: 7, resolvedFilesDays: 30 })
    expect(retentionOf(null)).toEqual(DEFAULT_RETENTION)
    expect(retentionOf({ statuses: [], transitions: [], settings: {} })).toEqual(DEFAULT_RETENTION)
    expect(retentionOf({ statuses: [], transitions: [], settings: { retention: { acceptedDays: 3, resolvedFilesDays: 90 } } })).toEqual({ acceptedDays: 3, resolvedFilesDays: 90 })
    expect(retentionOf({ statuses: [], transitions: [], settings: { retention: { acceptedDays: -1, resolvedFilesDays: 'beaucoup' } } })).toEqual(DEFAULT_RETENTION)
    expect(retentionOf({ statuses: [], transitions: [], settings: { retention: { acceptedDays: 0 } } })).toEqual(DEFAULT_RETENTION)
  })
})

describe('purge locale', () => {
  it('jamais `pending`, `conflict`, `rejected`, même très vieux ; leurs fichiers restent', async () => {
    const { engine, operation, advance, outbox, deleted, mediaStatus, server } = await setup({ acceptedDays: 1, resolvedFilesDays: 1 })
    server.refuseAll = true
    await operation('pending')
    await operation('conflict', 1)
    await operation('rejected', 2)

    advance(1000)
    await engine.run()

    expect(await outbox.counts()).toMatchObject({ pending: 1, conflict: 1, rejected: 1 })
    expect(deleted).toEqual([])
    expect(await mediaStatus(1)).toBe('pending')
    expect(await mediaStatus(2)).toBe('pending')
  })

  it('les opérations acceptées partent selon `acceptedDays` servi', async () => {
    const { engine, operation, advance, outbox } = await setup({ acceptedDays: 2, resolvedFilesDays: 30 })
    await operation('accepted')

    advance(1)
    await engine.run()
    expect(await outbox.counts()).toMatchObject({ accepted: 1 })

    advance(2)
    await engine.run()
    expect(await outbox.counts()).toMatchObject({ accepted: 0 })
  })

  it('les fichiers d’une opération `resolved` partent après `resolvedFilesDays`, la ligne est marquée, l’opération reste', async () => {
    const { engine, operation, advance, outbox, deleted, mediaStatus, issues } = await setup({ acceptedDays: 7, resolvedFilesDays: 10 })
    await operation('resolved', 1)
    expect(await issues.atRisk()).toEqual({ operations: 1, media: 1 })

    advance(9)
    await engine.run()
    expect(deleted).toEqual([])
    expect(await mediaStatus(1)).toBe('pending')
    expect(await issues.atRisk()).toEqual({ operations: 1, media: 1 })

    advance(2)
    await engine.run()
    expect(deleted).toEqual(['f1'])
    expect(await mediaStatus(1)).toBe('purged')
    expect(await outbox.counts()).toMatchObject({ resolved: 1 })
    expect(await issues.atRisk()).toEqual({ operations: 0, media: 0 })
  })

  it('par défaut, 30 jours pour les fichiers', async () => {
    const { engine, operation, advance, deleted } = await setup()
    await operation('resolved', 1)

    advance(29)
    await engine.run()
    expect(deleted).toEqual([])
    advance(2)
    await engine.run()
    expect(deleted).toEqual(['f1'])
  })

  it('un fichier encore cité par une opération en suspens reste', async () => {
    const { db, engine, operation, advance, outbox, deleted } = await setup({ acceptedDays: 7, resolvedFilesDays: 1 })
    const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: { mediaSha256: SHA(1) } })
    await outbox.record([{ operationId: id, result: 'rejected', code: 'invalid' }])
    await operation('resolved', 1)

    advance(5)
    await engine.run()

    expect(deleted).toEqual([])
    expect(await db.first("SELECT status FROM media WHERE sha256 = ?", [SHA(1)])).toEqual({ status: 'pending' })
  })

  it('un fichier verrouillé attend le passage suivant, sans arrêter les autres ni le passage', async () => {
    const { engine, operation, advance, blocked, deleted, mediaStatus } = await setup({ acceptedDays: 7, resolvedFilesDays: 1 })
    await operation('resolved', 1)
    await operation('resolved', 2)
    blocked.add('f1')

    advance(5)
    expect((await engine.run()).error).toBeNull()
    expect(deleted).toEqual(['f2'])
    expect(await mediaStatus(1)).toBe('pending')

    blocked.clear()
    await engine.run()
    expect(await mediaStatus(1)).toBe('purged')
  })

  it('rien n’est purgé après une réception en échec', async () => {
    const { engine, operation, advance, outbox, deleted, server } = await setup({ acceptedDays: 1, resolvedFilesDays: 1 })
    await operation('accepted')
    await operation('resolved', 1)
    advance(5)
    server.failNext = 'server'

    await engine.run()

    expect(await outbox.counts()).toMatchObject({ accepted: 1 })
    expect(deleted).toEqual([])
  })

  it('compteurs de diagnostic : opérations et fichiers purgés, sans aucune donnée métier', async () => {
    const { engine, operation, advance, diagnostics } = await setup({ acceptedDays: 2, resolvedFilesDays: 2 })
    await operation('accepted')
    await operation('resolved', 1)

    expect(await diagnostics.read()).toMatchObject({ purgedOperations: 0, purgedFiles: 0 })
    advance(3)
    await engine.run()
    expect(await diagnostics.read()).toMatchObject({ purgedOperations: 1, purgedFiles: 1 })

    await operation('accepted')
    advance(3)
    await engine.run()
    expect(await diagnostics.read()).toMatchObject({ purgedOperations: 2, purgedFiles: 1 })
  })
})
