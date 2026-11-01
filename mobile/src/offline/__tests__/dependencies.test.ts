import { MediaStore } from '../media'
import { migrate } from '../migrations'
import { MAX_RETRIES, Outbox } from '../outbox'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { openNodeDb } from '../testing/nodeDb'

async function setup() {
  const db = openNodeDb()
  await migrate(db)
  const server = new FakeServer()
  const engine = new SyncEngine({ db, transport: server, scopes: () => [] })
  return { db, server, engine, outbox: new Outbox(db), media: new MediaStore(db) }
}

const heartbeat = { type: 'device.heartbeat', payload: {} }

describe('dépendances et médias refusés', () => {
  it('un média refusé par le serveur est retenté, puis fait rejeter son opération ; les autres partent', async () => {
    const { server, engine, outbox, media } = await setup()
    const photo = await outbox.enqueue(undefined, { type: 'reception.package.photo', payload: { mediaSha256: 'a'.repeat(64) } })
    await media.add(undefined, { sha256: 'a'.repeat(64), path: 'file:///a.jpg', operationId: photo })
    await outbox.enqueue(undefined, heartbeat)
    server.refuseMedia.add('a'.repeat(64))

    const first = await engine.run()
    // Un envoi tronqué en route est refusé tel quel (empreinte) : il mérite un nouvel essai, programmé.
    expect(first).toMatchObject({ accepted: 1, retried: 1, error: null })
    expect(await media.pending()).toHaveLength(1)
    expect(server.applied.map((op) => op.operationId)).not.toContain(photo)
    await engine.run()
    await engine.run()

    expect((await outbox.journal()).find((entry) => entry.operationId === photo)).toMatchObject({ status: 'rejected', message: 'Photo refusée par le serveur.' })
    expect(await media.pending()).toEqual([])
  })

  it('n’envoie jamais une opération avant son média, même enregistrée pendant le passage', async () => {
    const { server, engine, outbox, media } = await setup()
    server.failMedia = true
    const photo = await outbox.enqueue(undefined, { type: 'reception.package.photo', payload: { mediaSha256: 'b'.repeat(64) } })
    await media.add(undefined, { sha256: 'b'.repeat(64), path: 'file:///b.jpg', operationId: photo })
    expect((await outbox.nextBatch(5)).map((op) => op.operationId)).not.toContain(photo)

    server.failMedia = false
    await engine.run()

    expect(server.operationsSeenWithoutMedia).toEqual([])
    expect(server.applied.map((op) => op.operationId)).toContain(photo)
  })

  it('retient de nouveau une photo réutilisée par une autre opération après un rejet', async () => {
    const { outbox, media } = await setup()
    const first = await outbox.enqueue(undefined, { type: 'reception.package.photo', payload: { mediaSha256: 'e'.repeat(64) } })
    await media.add(undefined, { sha256: 'e'.repeat(64), path: 'file:///e.jpg', operationId: first })
    await outbox.record([{ operationId: first, result: 'rejected', code: 'dependency_failed' }])

    const again = await outbox.enqueue(undefined, { type: 'reception.package.photo', payload: { mediaSha256: 'e'.repeat(64) } })
    await media.add(undefined, { sha256: 'e'.repeat(64), path: 'file:///e.jpg', operationId: again })

    expect((await media.pending()).map((entry) => entry.operationId)).toEqual([again])
    expect(await outbox.nextBatch(5)).toEqual([])
  })

  it('garde les images jusqu’à l’accusé de leur opération, puis les efface de l’appareil', async () => {
    const db = openNodeDb()
    await migrate(db)
    const server = new FakeServer()
    const deleted: string[] = []
    const engine = new SyncEngine({ db, transport: server, scopes: () => [], deleteFile: async (path) => { deleted.push(path) } })
    const outbox = new Outbox(db)
    const media = new MediaStore(db)
    const proof = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: { signatureSha256: 'f'.repeat(64) } })
    await media.add(undefined, { sha256: 'f'.repeat(64), path: 'file:///sig.png', operationId: proof })

    server.failNext = 'network'
    await engine.run()
    expect(deleted).toEqual([])

    await engine.run()
    expect(deleted).toEqual(['file:///sig.png'])
    await engine.run()
    expect(deleted).toEqual(['file:///sig.png'])
  })

  it('envoie la copie en clair d’un média chiffré et l’efface même si l’envoi échoue, sans toucher au fichier chiffré', async () => {
    const db = openNodeDb()
    await migrate(db)
    const server = new FakeServer()
    const released: string[] = []
    const deleted: string[] = []
    const sent: string[] = []
    const transport = { ...server, push: server.push.bind(server), bootstrap: server.bootstrap.bind(server), changes: server.changes.bind(server),
      uploadMedia: async (upload: { sha256: string; path: string }) => { sent.push(upload.path); return server.uploadMedia(upload) } }
    const engine = new SyncEngine({
      db, transport, scopes: () => [], deleteFile: async (path) => { deleted.push(path) },
      openMedia: async (path) => ({ uri: `cache/upload/${path.split('/').pop()}.plain`, release: async () => { released.push(path) } }),
    })
    const outbox = new Outbox(db)
    const media = new MediaStore(db)
    const proof = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
    await media.add(undefined, { sha256: 'g'.repeat(64), path: 'docs/media/g.png.enc', operationId: proof })

    server.failMedia = true
    await engine.run()
    expect(released).toEqual(['docs/media/g.png.enc'])
    expect(deleted).toEqual([])
    expect(await media.pending()).toHaveLength(1)

    server.failMedia = false
    await engine.run()
    expect(sent.at(-1)).toBe('cache/upload/g.png.enc.plain')
    expect(deleted).toEqual(['docs/media/g.png.enc'])
  })

  it('ne retente pas le média d’une opération déjà rejetée', async () => {
    const { outbox, media } = await setup()
    const photo = await outbox.enqueue(undefined, { type: 'reception.package.photo', payload: { mediaSha256: 'c'.repeat(64) } })
    await media.add(undefined, { sha256: 'c'.repeat(64), path: 'file:///c.jpg', operationId: photo })

    await outbox.record([{ operationId: photo, result: 'rejected', code: 'dependency_failed' }])

    expect(await media.pending()).toEqual([])
  })

  it('une opération rejetée sur l’appareil fait rejeter celles qui en dépendent, sans les faire attendre', async () => {
    const { server, engine, outbox } = await setup()
    const first = await outbox.enqueue(undefined, heartbeat)
    const second = await outbox.enqueue(undefined, { ...heartbeat, dependsOn: [first] })
    const third = await outbox.enqueue(undefined, { ...heartbeat, dependsOn: [second] })
    const free = await outbox.enqueue(undefined, heartbeat)
    server.invalidFor.add(first)

    await engine.run()
    // Le renvoi s'arrête au premier `retry` (celle qui dépendait de la fautive) : la suite part au passage suivant.
    await engine.run()

    const journal = new Map((await outbox.journal()).map((entry) => [entry.operationId, entry]))
    expect(journal.get(second)).toMatchObject({ status: 'rejected', message: 'Une opération dont celle-ci dépend n’a pas été acceptée.' })
    expect(journal.get(third)?.status).toBe('rejected')
    expect(journal.get(free)?.status).toBe('accepted')
  })

  it('un conflit fait rejeter, sur l’appareil, ce qui en dépend', async () => {
    const { outbox } = await setup()
    const first = await outbox.enqueue(undefined, heartbeat)
    const second = await outbox.enqueue(undefined, { ...heartbeat, dependsOn: [first] })

    await outbox.record([{ operationId: first, result: 'conflict', code: 'conflict' }])

    expect((await outbox.journal()).find((entry) => entry.operationId === second)?.status).toBe('rejected')
  })

  it('le serveur fait attendre une dépendance inconnue et retient la suite du lot', async () => {
    const { server } = await setup()

    const results = await server.push([
      { operationId: 'B', type: 'device.heartbeat', target: null, payload: {}, dependsOn: ['A'], occurredAtDevice: '', entityVersion: null },
      { operationId: 'C', type: 'device.heartbeat', target: null, payload: {}, dependsOn: [], occurredAtDevice: '', entityVersion: null },
    ])

    expect(results).toMatchObject([{ result: 'retry', code: 'dependency_pending' }, { result: 'retry', code: 'held' }])
  })

  it('`held` ne compte pas dans les tentatives : seuls les refus propres font abandonner', async () => {
    const { outbox } = await setup()
    const id = await outbox.enqueue(undefined, heartbeat)

    for (let i = 0; i < MAX_RETRIES - 1; i++) await outbox.record([{ operationId: id, result: 'retry', code: 'server_error' }])
    for (let i = 0; i < 5; i++) await outbox.record([{ operationId: id, result: 'retry', code: 'held' }])
    expect(await outbox.counts()).toMatchObject({ pending: 1, rejected: 0 })

    await outbox.record([{ operationId: id, result: 'retry', code: 'server_error' }])
    expect(await outbox.counts()).toMatchObject({ pending: 0, rejected: 1 })
    expect((await outbox.journal())[0].message).toBe('Refusée après trop de tentatives.')
  })
})
