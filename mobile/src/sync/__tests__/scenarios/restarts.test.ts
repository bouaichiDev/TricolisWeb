import { FakeServer } from '@/offline/testing/fakeServer'
import { fieldDevice, killable } from '@/testing/fieldDevice'

const SCOPE = 'depot:D1'

type Stage = 'after-media' | 'before-push' | 'after-push' | 'after-pull-page'

/**
 * Un appareil qui s'arrête net à une étape : une preuve avec sa photo et un autre
 * geste en attente. Après le redémarrage, tout doit finir accepté, une seule fois.
 */
async function crashAt(stage: Stage) {
  const server = new FakeServer()
  server.catalog.set(SCOPE, { receptions: [{ id: 'R1', displayNumber: 'IKEA-1', closedAt: null, version: 1 }] })
  const { control, guard } = killable()
  const first = await fieldDevice(server, { scopes: [SCOPE], wrap: guard })

  first.disk.files.set('camera/p.jpg', new TextEncoder().encode('photo du colis'))
  const photo = await first.secure.keep('camera/p.jpg', 'jpg')
  const proof = await first.outbox.enqueue(undefined, { type: 'reception.package.photo', target: { type: 'reception', id: 'R1' }, payload: { mediaSha256: photo.sha256 } })
  await first.media.add(undefined, { sha256: photo.sha256, path: photo.path, operationId: proof })
  const other = await first.outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })

  // L'arrêt : la demande a abouti au serveur, l'appareil meurt avant d'avoir rien écrit de sa réponse.
  first.network.before = (call) => {
    if (stage === 'before-push' && call === 'push') control.kill()
    if (stage === 'after-pull-page' && (call === 'changes' || call === 'bootstrap')) control.kill()
  }
  first.network.after = (call) => {
    if (stage === 'after-media' && call === 'media') control.kill()
    if (stage === 'after-push' && call === 'push') control.kill()
  }
  await first.engine.run().catch(() => undefined)
  const seenAtCrash = { media: server.mediaUploads.get(photo.sha256) ?? 0, applied: server.applied.length }

  const restarted = await first.restart()
  await restarted.engine.run()
  await restarted.engine.run()

  return { server, restarted, photo, ids: [proof, other], seenAtCrash }
}

describe('scénario : redémarrage à chaque étape', () => {
  it.each<[Stage, string]>([
    ['after-media', 'entre l’envoi du média et son enregistrement'],
    ['before-push', 'entre le média enregistré et l’envoi de l’opération'],
    ['after-push', 'entre l’envoi de l’opération et l’enregistrement de sa réponse'],
    ['after-pull-page', 'pendant la réception, après l’envoi'],
  ])('arrêt %s (%s) : tout converge, sans doublon', async (stage) => {
    const { server, restarted, photo, ids } = await crashAt(stage)

    expect(server.applied.map((op) => op.operationId).sort()).toEqual([...ids].sort())
    expect(new Set(server.applied.map((op) => op.operationId)).size).toBe(2)
    expect(server.media.size).toBe(1)
    expect(await restarted.outbox.counts()).toMatchObject({ pending: 0, accepted: 2, rejected: 0, conflict: 0 })
    expect(await restarted.db.first('SELECT status, document_id FROM media WHERE sha256 = ?', [photo.sha256])).toEqual({ status: 'purged', document_id: 'DOC-1' })
    expect(restarted.disk.deleted).toEqual([photo.path])
    expect(server.operationsSeenWithoutMedia).toEqual([])
    restarted.close()
  })

  it('mort après l’envoi d’un média : il repart, le serveur rend le même document', async () => {
    const { server, seenAtCrash, restarted, photo } = await crashAt('after-media')

    expect(seenAtCrash.media).toBe(1)
    expect(server.mediaUploads.get(photo.sha256)).toBe(2)
    expect(server.media.size).toBe(1)
    restarted.close()
  })

  it('mort après l’envoi d’un lot : le renvoi rejoue la réponse gardée, rien n’est appliqué deux fois', async () => {
    const { server, seenAtCrash, restarted } = await crashAt('after-push')

    expect(seenAtCrash.applied).toBe(2)
    expect(server.applied).toHaveLength(2)
    expect(server.pushCalls).toBe(2)
    restarted.close()
  })

  it('une copie en clair laissée par l’arrêt n’est pas prise pour un média', async () => {
    const { restarted } = await crashAt('after-media')

    // La copie d'envoi vit dans le cache : le balayage du démarrage la retire (voir `orphans`).
    expect([...restarted.disk.files.keys()].filter((path) => path.startsWith('docs/media/'))).toEqual([])
    restarted.close()
  })

  it('l’application redémarrée n’a rien oublié de ce qui attendait', async () => {
    const server = new FakeServer()
    const device = await fieldDevice(server)
    device.network.online = false
    const ids = [await device.outbox.enqueue(undefined, { type: 'a', payload: {} }), await device.outbox.enqueue(undefined, { type: 'b', payload: {} })]

    const restarted = await device.restart()
    expect((await restarted.outbox.nextBatch(5)).map((op) => op.operationId)).toEqual(ids)
    restarted.network.online = true
    await restarted.engine.run()

    expect(server.applied.map((op) => op.operationId)).toEqual(ids)
    restarted.close()
  })
})
