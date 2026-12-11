import { DEFAULT_MEDIA_RETRY } from '@/offline/mediaBackoff'
import { SyncEngine } from '@/offline/syncEngine'
import { FakeServer } from '@/offline/testing/fakeServer'
import type { MediaUpload, SyncTransport } from '@/offline/transport'
import { TransportError } from '@/offline/transport'
import { engineFixture, SHA } from '@/testing/engineFixture'

const MINUTE = 60_000
const TOTAL = 200

/** Le faux serveur derrière une panne au choix pour chaque envoi de média. */
function behind(server: FakeServer, fault: (upload: MediaUpload) => TransportError | null): SyncTransport {
  return {
    push: (operations) => server.push(operations),
    bootstrap: (scope, after) => server.bootstrap(scope, after),
    changes: (scope, since, etag) => server.changes(scope, since, etag),
    uploadMedia: async (upload) => {
      const failure = fault(upload)
      if (failure !== null) throw failure
      return server.uploadMedia(upload)
    },
  }
}

async function device(transport: SyncTransport) {
  const clock = { now: new Date('2026-11-03T08:00:00.000Z') }
  const context = await engineFixture(() => clock.now)
  const deleted: string[] = []
  const engine = new SyncEngine({ db: context.db, scopes: () => [], now: () => clock.now, random: () => 0.5, transport, deleteFile: async (path) => { deleted.push(path) } })
  const advance = (ms: number) => { clock.now = new Date(clock.now.getTime() + ms) }
  return { ...context, clock, engine, advance, deleted }
}

describe('scénario : 200 photos sous pannes', () => {
  it('le serveur en cale une sur dix pendant une heure : les autres partent, aucune perdue ni doublée, rien sans sa photo', async () => {
    const server = new FakeServer()
    const failing = new Set(Array.from({ length: TOTAL / 10 }, (_, i) => SHA(i * 10)))
    let healed = false
    const { db, outbox, media, engine, advance, deleted } = await device(behind(server, ({ sha256 }) => (!healed && failing.has(sha256) ? new TransportError('server', 'HTTP 500') : null)))
    for (let i = 0; i < TOTAL; i++) {
      const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', target: { type: 'tour', id: `T${i}` }, payload: { mediaSha256: SHA(i) } })
      await media.add(undefined, { sha256: SHA(i), path: `file:///${i}.jpg`, operationId: id })
    }

    // Une panne isolée n'arrête rien : `failuresInARow` repart à chaque succès.
    await engine.run()
    expect(server.media.size).toBe(TOTAL - failing.size)
    expect(await outbox.counts()).toMatchObject({ accepted: TOTAL - failing.size, pending: failing.size })

    for (let minutes = 0; minutes < 60; minutes += 5) {
      advance(5 * MINUTE)
      await engine.run()
    }
    const tried = (await db.first<{ total: number }>('SELECT MAX(failures) AS total FROM media'))?.total ?? 0
    // Sans le délai, 13 passages auraient fait 13 essais de chaque fichier.
    expect(tried).toBeLessThan(13)
    expect(deleted).toHaveLength(TOTAL - failing.size)

    healed = true
    advance(DEFAULT_MEDIA_RETRY.capMs)
    await engine.run()

    expect(await outbox.counts()).toMatchObject({ accepted: TOTAL, pending: 0 })
    expect(server.operationsSeenWithoutMedia).toEqual([])
    expect([...server.mediaUploads.values()].every((count) => count === 1)).toBe(true)
    expect(new Set(deleted).size).toBe(TOTAL)
  })

  it('panne totale du serveur : trois essais par passage, chaque fichier compté une fois, jusqu’au retour', async () => {
    const server = new FakeServer()
    let down = true
    let attempts = 0
    const { outbox, media, engine, advance } = await device(behind(server, () => {
      if (!down) return null
      attempts++
      return new TransportError('server', 'HTTP 503')
    }))
    for (let i = 0; i < 30; i++) {
      const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
      await media.add(undefined, { sha256: SHA(i), path: `file:///${i}.jpg`, operationId: id })
    }

    await engine.run()
    expect(attempts).toBe(3)
    advance(1000)
    await engine.run()
    expect(attempts).toBe(6)

    down = false
    advance(DEFAULT_MEDIA_RETRY.capMs)
    await engine.run()
    expect(await outbox.counts()).toMatchObject({ accepted: 30, pending: 0 })
  })

  it('coupure du réseau au milieu : rien de compté, reprise là où ça s’est arrêté', async () => {
    const server = new FakeServer()
    let uploads = 0
    const { db, outbox, media, engine } = await device(behind(server, () => (++uploads === 50 ? new TransportError('network', 'Serveur injoignable.') : null)))
    for (let i = 0; i < TOTAL; i++) {
      const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
      await media.add(undefined, { sha256: SHA(i), path: `file:///${i}.jpg`, operationId: id })
    }

    await engine.run()
    expect(server.media.size).toBe(49)
    expect(await db.first('SELECT SUM(failures) AS total FROM media')).toEqual({ total: 0 })

    await engine.run()
    expect(await outbox.counts()).toMatchObject({ accepted: TOTAL, pending: 0 })
  })
})

describe('l’ordre, quand un geste attend celui dont la photo est calée', () => {
  async function closing() {
    const server = new FakeServer()
    const state = { down: true }
    const context = await device(behind(server, () => (state.down ? new TransportError('network', 'Le serveur ne répond pas.', 'timeout') : null)))
    const target = { type: 'tour', id: 'T1' }
    const end = await context.outbox.enqueue(undefined, { type: 'tour.service.end', target, payload: { orderServiceId: 'SV1' } })
    await context.media.add(undefined, { sha256: SHA(1), path: 'file:///fin.jpg', operationId: end })
    const close = await context.outbox.enqueue(undefined, { type: 'tour.service.close', target, waitsFor: [end], payload: { orderServiceId: 'SV1', status: 'completed' } })
    const other = await context.outbox.enqueue(undefined, { type: 'tour.package.load', target: { type: 'tour', id: 'T2' }, payload: {} })
    return { ...context, server, state, end, close, other }
  }

  it('`tour.service.close` attend sa fin, même en plein délai, sans retenir les autres tournées ; puis part après elle', async () => {
    const { server, state, engine, advance, end, close, other } = await closing()

    await engine.run()
    expect(server.applied.map((op) => op.operationId)).toEqual([other])

    advance(DEFAULT_MEDIA_RETRY.baseMs / 2)
    await engine.run()
    expect(server.applied.map((op) => op.operationId)).toEqual([other])

    state.down = false
    advance(DEFAULT_MEDIA_RETRY.capMs)
    await engine.run()
    expect(server.applied.map((op) => op.operationId)).toEqual([other, end, close])
  })

  it('abandonnée après des jours, la fin ne retient plus sa clôture, et le serveur juge', async () => {
    const { server, outbox, engine, advance, end, close, other } = await closing()

    for (let hour = 0; hour < 8 * 24; hour += 2) {
      await engine.run()
      advance(120 * MINUTE)
    }

    expect((await outbox.journal()).map((entry) => [entry.operationId, entry.status])).toEqual([[other, 'accepted'], [close, 'accepted'], [end, 'rejected']])
    expect(server.applied.map((op) => op.operationId)).toEqual([other, close])
    expect(server.applied.at(-1)?.waitsFor).toEqual([])
  })
})
