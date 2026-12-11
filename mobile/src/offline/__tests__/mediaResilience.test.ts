import { Diagnostics } from '../diagnostics'
import { MediaStore } from '../media'
import { MediaTemporarilyUnavailable } from '../mediaErrors'
import { migrate } from '../migrations'
import { Outbox } from '../outbox'
import { Settings } from '../settings'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { openNodeDb } from '../testing/nodeDb'

async function setup() {
  const db = openNodeDb()
  await migrate(db)
  const outbox = new Outbox(db)
  const media = new MediaStore(db)
  const photo = async (sha256: string) => {
    const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: { mediaSha256: sha256 } })
    await media.add(undefined, { sha256, path: `docs/media/${sha256}.jpg.enc`, operationId: id })
    return id
  }
  return { db, outbox, media, photo, server: new FakeServer() }
}

describe('un média illisible ne bloque que son opération', () => {
  it('rejette cette opération avec son motif, garde le fichier, et tout le reste part', async () => {
    const { db, outbox, media, photo, server } = await setup()
    const bad = await photo('bad')
    const after = await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    const good = await photo('good')
    const deleted: string[] = []
    const engine = new SyncEngine({
      db, transport: server, scopes: () => ['driver'], deleteFile: async (path) => { deleted.push(path) },
      openMedia: async (path) => {
        if (path.includes('bad')) throw new Error('GCM tag mismatch')
        return { uri: path, release: async () => undefined }
      },
    })

    const report = await engine.run()

    expect(report.error).toBeNull()
    expect(server.applied.map((op) => op.operationId)).toEqual([after, good])
    expect(await outbox.counts()).toMatchObject({ pending: 0, rejected: 1, accepted: 2 })
    expect((await outbox.journal()).find((entry) => entry.operationId === bad)?.message).toBe('Ce fichier n’est plus lisible sur l’appareil : il est conservé, signalez-le à votre responsable.')
    expect(deleted).toEqual(['docs/media/good.jpg.enc'])
    expect(await media.pending()).toEqual([])
  })

  it('le rejet porte le code `media_unreadable`, repris par ce qui en dépend', async () => {
    const { db, outbox, photo, server } = await setup()
    const bad = await photo('bad')
    const child = await outbox.enqueue(undefined, { type: 'x', payload: {}, dependsOn: [bad] })
    const engine = new SyncEngine({ db, transport: server, scopes: () => [], openMedia: async () => { throw new Error('illisible') } })

    await engine.run()

    expect(await db.first("SELECT json_extract(result, '$.code') AS code FROM outbox WHERE operation_id = ?", [bad])).toEqual({ code: 'media_unreadable' })
    expect(await db.first("SELECT status, json_extract(result, '$.code') AS code FROM outbox WHERE operation_id = ?", [child])).toEqual({ status: 'rejected', code: 'dependency_failed' })
  })

  it('une autre photo de l’opération déjà rejetée n’est pas envoyée pour rien', async () => {
    const { db, outbox, media, server } = await setup()
    const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
    await media.add(undefined, { sha256: 'bad', path: 'bad', operationId: id })
    await media.add(undefined, { sha256: 'fine', path: 'fine', operationId: id })
    const engine = new SyncEngine({
      db, transport: server, scopes: () => [],
      openMedia: async (path) => {
        if (path === 'bad') throw new Error('illisible')
        return { uri: path, release: async () => undefined }
      },
    })

    await engine.run()

    expect(server.media.has('fine')).toBe(false)
  })

  it('une panne passagère (disque plein à la copie, trousseau pas encore ouvert) attend sans rien rejeter', async () => {
    const { db, outbox, photo, server } = await setup()
    await photo('later')
    const after = await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    let unavailable = true
    const engine = new SyncEngine({
      db, transport: server, scopes: () => [],
      openMedia: async (path) => {
        if (unavailable) throw new MediaTemporarilyUnavailable('disque plein')
        return { uri: path, release: async () => undefined }
      },
    })

    const report = await engine.run()

    expect(report).toMatchObject({ retried: 1, error: null })
    expect(server.applied.map((op) => op.operationId)).toEqual([after])
    expect(await outbox.counts()).toMatchObject({ pending: 1, rejected: 0 })

    unavailable = false
    await engine.run()
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 2 })
  })

  it('une copie en clair qui ne s’efface pas n’arrête pas le passage', async () => {
    const { db, outbox, photo, server } = await setup()
    await photo('sha')
    const engine = new SyncEngine({
      db, transport: server, scopes: () => [],
      openMedia: async (path) => ({ uri: path, release: async () => { throw new Error('verrouillé') } }),
    })

    expect((await engine.run()).error).toBeNull()
    expect(await outbox.counts()).toMatchObject({ accepted: 1 })
  })
})

describe('compteurs de diagnostic', () => {
  it('comptent passages, durée, octets et pannes par classe, sans aucune donnée métier', async () => {
    const { db, outbox, server } = await setup()
    const clock = { now: new Date('2026-11-01T08:00:00Z') }
    const diagnostics = new Diagnostics(db, new Settings(db), () => clock.now, async () => 1234)
    const engine = new SyncEngine({ db, transport: server, scopes: () => [], now: () => clock.now, diagnostics })
    await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: { recipientName: 'Anne Dupont' } })
    diagnostics.traffic(100, 50)

    await engine.run()
    server.failNext = 'network'
    await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    await engine.run()

    const view = await diagnostics.read()
    expect(view).toMatchObject({ passes: 2, bytesSent: 100, bytesReceived: 50, failures: { network: 1 }, queue: 1, mediaFiles: 0, mediaBytes: 1234, lastSuccessAt: '2026-11-01T08:00:00.000Z' })
    expect(JSON.stringify(await new Settings(db).get('diagnostics.days'))).not.toContain('Anne')
  })

  it('oublient les jours au-delà de la fenêtre', async () => {
    const { db } = await setup()
    const clock = { now: new Date('2026-11-01T08:00:00Z') }
    const diagnostics = new Diagnostics(db, new Settings(db), () => clock.now, async () => 0)
    await diagnostics.recordPass({ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: null }, 10)

    clock.now = new Date('2026-11-10T08:00:00Z')
    await diagnostics.recordPass({ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: 'server' }, 20)

    expect(await diagnostics.read()).toMatchObject({ passes: 1, durationMs: 20, failures: { server: 1 } })
  })
})
