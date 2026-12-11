import { MAX_RETRIES } from '../outboxHolds'
import type { Outbox } from '../outbox'
import { SyncEngine } from '../syncEngine'
import type { PushResult } from '../transport'
import { TransportError } from '../transport'
import { engineFixture, fakeTransport, SHA } from '@/testing/engineFixture'

describe('une opération mise à l’écart', () => {
  const refused = (operationId: string): PushResult => ({ operationId, result: 'retry', code: 'reserved', message: 'Réservée.' })

  async function parked(outbox: Outbox, target: { type: string; id: string }) {
    const id = await outbox.enqueue(undefined, { type: 'tour.stop.arrive', target, payload: {} })
    for (let i = 0; i < MAX_RETRIES; i++) await outbox.record([refused(id)])
    return id
  }

  it('retient ce qui la suit sur la même cible, pas sur les autres', async () => {
    const { outbox } = await engineFixture()
    const before = await outbox.enqueue(undefined, { type: 'tour.package.load', target: { type: 'tour', id: 'T1' }, payload: {} })
    await parked(outbox, { type: 'tour', id: 'T1' })
    await outbox.enqueue(undefined, { type: 'tour.package.deliver', target: { type: 'tour', id: 'T1' }, payload: {} })
    const other = await outbox.enqueue(undefined, { type: 'tour.package.deliver', target: { type: 'tour', id: 'T2' }, payload: {} })
    const free = await outbox.enqueue(undefined, { type: 'driver.activity.start', target: { type: 'driver_activity' }, payload: {} })

    expect((await outbox.nextBatch(10)).map((operation) => operation.operationId)).toEqual([before, other, free])
  })

  it('mise à l’écart pour une photo seulement : ce qui suit sur la tournée n’attend pas', async () => {
    const { outbox, media } = await engineFixture()
    const target = { type: 'tour', id: 'T1' }
    const proof = await outbox.enqueue(undefined, { type: 'tour.stop.proof', target, payload: {} })
    await media.add(undefined, { sha256: SHA(1), path: 'file:///p.jpg', operationId: proof })
    for (let i = 0; i < MAX_RETRIES; i++) await outbox.record([{ operationId: proof, result: 'retry', code: 'media_failed', message: 'Photo pas envoyée.' }])
    const next = await outbox.enqueue(undefined, { type: 'tour.package.deliver', target, payload: {} })

    expect((await outbox.nextBatch(10)).map((operation) => operation.operationId)).toEqual([next])
  })
})

describe('le changement de compte', () => {
  it('compte aussi les fichiers d’un conflit écarté : rien ne s’efface sans le dire', async () => {
    const { outbox, media, issues } = await engineFixture()
    const id = await outbox.enqueue(undefined, { type: 'depot.return.confirm', payload: {} })
    await media.add(undefined, { sha256: SHA(1), path: 'file:///p.jpg', operationId: id })
    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Déjà confirmé.' }])
    await issues.dismiss(id)

    expect(await issues.atRisk()).toEqual({ operations: 1, media: 1 })
  })
})

describe('le retéléchargement périodique', () => {
  const DAY = 86_400_000
  const scope = 'driver'

  async function stale() {
    const context = await engineFixture()
    await context.db.run("INSERT INTO sync_state (scope, cursor, bootstrapped_at) VALUES (?, 'c1', ?)", [scope, new Date(Date.now() - 8 * DAY).toISOString()])
    return context
  }

  it('prend d’abord le delta ; un téléchargement interrompu ne l’empêche pas et n’arrête pas le passage', async () => {
    const { db, cache } = await stale()
    const report = await new SyncEngine({
      db, scopes: () => [scope],
      transport: fakeTransport({
        changes: async () => ({ upserts: { packages: [{ id: 'K1' }] }, tombstones: [], cursor: 'c2' }) as never,
        bootstrap: async () => { throw new TransportError('server', 'HTTP 503') },
      }),
    }).run()

    expect(report.error).toBeNull()
    expect(await cache.get('package', 'K1', scope)).not.toBeNull()
    expect((await db.first<{ cursor: string }>('SELECT cursor FROM sync_state WHERE scope = ?', [scope]))?.cursor).toBe('c2')
  })

  it('un téléchargement réussi remet le compteur à zéro', async () => {
    const { db } = await stale()
    let downloads = 0
    const engine = new SyncEngine({
      db, scopes: () => [scope],
      transport: fakeTransport({ bootstrap: async () => { downloads++; return { entities: {}, referentials: null, cursor: 'c3', next: null, complete: true } as never } }),
    })

    await engine.run()
    await engine.run()

    expect(downloads).toBe(1)
  })
})
