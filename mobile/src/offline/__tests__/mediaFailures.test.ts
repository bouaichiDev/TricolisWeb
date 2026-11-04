import { DEFAULT_MEDIA_RETRY } from '../mediaBackoff'
import { SyncEngine } from '../syncEngine'
import { MAX_RETRIES } from '../outboxHolds'
import { TransportError } from '../transport'
import { accept, engineFixture, fakeTransport, SHA } from '@/testing/engineFixture'

describe('un média en échec', () => {
  async function withPhoto() {
    const context = await engineFixture()
    const proof = await context.outbox.enqueue(undefined, { type: 'tour.stop.proof', target: { type: 'tour', id: 'T1' }, payload: {} })
    await context.media.add(undefined, { sha256: SHA(1), path: 'file:///p1.jpg', operationId: proof })
    const scan = await context.outbox.enqueue(undefined, { type: 'tour.package.load', target: { type: 'tour', id: 'T2' }, payload: {} })
    return { ...context, proof, scan }
  }

  it('un refus du serveur sur ce fichier : le reste part, la réception a lieu, un nouvel essai est prévu', async () => {
    const { db, outbox, scan, proof } = await withPhoto()
    let pulled = 0

    const report = await new SyncEngine({
      db, scopes: () => ['driver'],
      transport: fakeTransport({
        uploadMedia: async () => { throw new TransportError('server', 'HTTP 403') },
        bootstrap: async () => { pulled++; return { entities: {}, referentials: null, cursor: 'c', next: null, complete: true } as never },
      }),
    }).run()

    expect(report).toMatchObject({ accepted: 1, retried: 1, error: null })
    expect(pulled).toBe(1)
    const rows = await db.all<{ operation_id: string; status: string }>('SELECT operation_id, status FROM outbox')
    expect(rows.find((row) => row.operation_id === scan)?.status).toBe('accepted')
    expect(rows.find((row) => row.operation_id === proof)?.status).toBe('pending')
    expect(await outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('une panne réseau sur le média ne compte pas contre l’opération, et n’essaie pas les suivants', async () => {
    const { db, outbox, media, proof } = await withPhoto()
    await media.add(undefined, { sha256: SHA(2), path: 'file:///p2.jpg', operationId: proof })
    let tried = 0

    await new SyncEngine({
      db, scopes: () => [],
      transport: fakeTransport({ uploadMedia: async () => { tried++; throw new TransportError('network', 'Serveur injoignable.') } }),
    }).run()

    expect(tried).toBe(1)
    expect((await db.first<{ attempts: number }>('SELECT attempts FROM outbox WHERE operation_id = ?', [proof]))?.attempts).toBe(0)
    expect(await outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('un accès révoqué pendant l’envoi arrête tout le passage', async () => {
    const { db } = await withPhoto()
    let pushes = 0

    const report = await new SyncEngine({
      db, scopes: () => [],
      transport: fakeTransport({
        uploadMedia: async () => { throw new TransportError('revoked', 'Accès fermé.') },
        push: async (operations) => { pushes++; return accept(operations) },
      }),
    }).run()

    expect(report.error).toBe('revoked')
    expect(pushes).toBe(0)
  })

  it('n’insiste pas au-delà de quelques fichiers refusés de suite, sans bloquer ceux qui marchent ensuite au passage suivant', async () => {
    const { db, outbox, media } = await engineFixture()
    for (let i = 1; i <= 6; i++) {
      const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
      await media.add(undefined, { sha256: SHA(i), path: `file:///p${i}.jpg`, operationId: id })
    }
    let tried = 0

    await new SyncEngine({
      db, scopes: () => [],
      transport: fakeTransport({ uploadMedia: async () => { tried++; throw new TransportError('server', 'HTTP 503') } }),
    }).run()

    expect(tried).toBe(3)
  })

  it('refusé trop souvent, il devient visible à traiter et ne se retente plus à chaque passage ; le renvoi manuel reprend', async () => {
    const clock = { now: new Date('2026-11-03T08:00:00Z') }
    const { db, issues, proof } = await withPhoto()
    let tried = 0
    const engine = new SyncEngine({
      db, scopes: () => [], now: () => clock.now,
      transport: fakeTransport({ uploadMedia: async () => { tried++; throw new TransportError('server', 'HTTP 403') } }),
    })
    const passAfter = async (ms: number) => {
      await engine.run()
      clock.now = new Date(clock.now.getTime() + ms)
    }

    for (let i = 0; i < MAX_RETRIES; i++) await passAfter(DEFAULT_MEDIA_RETRY.capMs)
    expect(tried).toBe(MAX_RETRIES)
    await passAfter(0)
    expect(tried).toBe(MAX_RETRIES + 1)
    // Mis à l'écart à ce rythme : même à l'heure de son fichier, il ne se retente plus à chaque passage.
    await passAfter(0)
    expect(tried).toBe(MAX_RETRIES + 1)

    expect((await issues.list()).map((issue) => [issue.operationId, issue.code])).toEqual([[proof, 'media_failed']])
    await issues.retryNow(proof)
    await engine.run()
    expect(tried).toBe(MAX_RETRIES + 2)
  })
})

describe('un média qui échoue « réseau » alors que le serveur répond au reste', () => {
  it('c’est le fichier : compté contre lui, pour finir visible au lieu d’être retenté en silence', async () => {
    const { db, outbox, media } = await engineFixture()
    const proof = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
    await media.add(undefined, { sha256: SHA(1), path: 'file:///p.png', operationId: proof })

    await new SyncEngine({
      db, scopes: () => ['driver'],
      transport: fakeTransport({ uploadMedia: async () => { throw new TransportError('network', 'Serveur injoignable.') } }),
    }).run()

    expect((await db.first<{ failures: number }>('SELECT failures FROM media'))?.failures).toBe(1)
    expect((await db.first<{ attempts: number }>('SELECT attempts FROM outbox WHERE operation_id = ?', [proof]))?.attempts).toBe(1)
  })

  it('une vraie coupure, où rien ne répond : rien n’est compté', async () => {
    const { db, outbox, media } = await engineFixture()
    const proof = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
    await media.add(undefined, { sha256: SHA(1), path: 'file:///p.png', operationId: proof })
    const down = async () => { throw new TransportError('network', 'Serveur injoignable.') }

    const report = await new SyncEngine({ db, scopes: () => ['driver'], transport: fakeTransport({ uploadMedia: down, bootstrap: down, changes: down }) }).run()

    expect(report.error).toBe('network')
    expect((await db.first<{ failures: number }>('SELECT failures FROM media'))?.failures).toBe(0)
  })
})
