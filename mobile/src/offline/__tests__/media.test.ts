import { MediaStore } from '../media'
import { migrate } from '../migrations'
import { Outbox } from '../outbox'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { openNodeDb } from '../testing/nodeDb'

const SHA = 'a'.repeat(64)

async function setup(files = new Set(['file:///photo.jpg'])) {
  const db = openNodeDb()
  await migrate(db)
  const server = new FakeServer()
  const outbox = new Outbox(db)
  const engine = new SyncEngine({ db, transport: server, scopes: () => [], fileExists: async (path) => files.has(path) })
  const photo = await db.transaction(async (tx) => {
    const id = await outbox.enqueue(tx, { type: 'reception.package.photo', payload: { mediaSha256: SHA } })
    await new MediaStore(db).add(tx, { sha256: SHA, path: 'file:///photo.jpg', operationId: id })
    return id
  })
  return { db, server, outbox, engine, photo }
}

describe('médias hors ligne', () => {
  it('envoie le média avant l’opération qui le cite', async () => {
    const { server, outbox, engine } = await setup()

    await engine.run()

    expect(server.media.has(SHA)).toBe(true)
    expect(server.operationsSeenWithoutMedia).toEqual([])
    expect(await outbox.counts()).toMatchObject({ accepted: 1 })
  })

  it('coupure pendant l’envoi du média : l’opération qui l’attend ne part pas, un nouvel essai est prévu, rien n’est perdu', async () => {
    const { server, outbox, engine } = await setup()
    server.failMedia = true

    const report = await engine.run()

    expect(report.retried).toBe(1)
    expect(server.pushCalls).toBe(0)
    expect(await outbox.counts()).toMatchObject({ pending: 1 })

    server.failMedia = false
    await engine.run()
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 1 })
  })

  it('un média renvoyé rend le même document', async () => {
    const { db, server, engine } = await setup()
    server.media.set(SHA, 'DOC-EXISTANT')

    await engine.run()

    expect(await db.first('SELECT status, document_id FROM media')).toEqual({ status: 'uploaded', document_id: 'DOC-EXISTANT' })
  })

  it('fichier disparu : l’opération est rejetée sur l’appareil, avec son motif', async () => {
    const { outbox, engine, server } = await setup(new Set())

    await engine.run()

    expect(server.pushCalls).toBe(0)
    expect(await outbox.counts()).toMatchObject({ pending: 0, rejected: 1 })
    expect((await outbox.journal())[0].message).toBe('Le fichier n’est plus sur l’appareil.')
  })
})
