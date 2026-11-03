import { SyncEngine } from '../syncEngine'
import type { SyncTransport } from '../transport'
import { TransportError } from '../transport'
import { accept, engineFixture, fakeTransport } from '@/testing/engineFixture'

describe('une clôture après un gros travail hors ligne', () => {
  it('ne cite que les dépendances encore en attente : jamais plus que le serveur n’accepte, et elle finit acceptée', async () => {
    const { db, outbox } = await engineFixture()
    const checks: string[] = []
    for (let i = 0; i < 350; i++) checks.push(await outbox.enqueue(undefined, { type: 'reception.package.check', payload: {} }))
    const closing = await outbox.enqueue(undefined, { type: 'reception.close', dependsOn: checks, payload: {} })
    const biggest: number[] = []

    const report = await new SyncEngine({
      db, scopes: () => [],
      transport: fakeTransport({
        push: async (operations) => {
          biggest.push(Math.max(...operations.map((operation) => operation.dependsOn?.length ?? 0)))
          if (operations.some((operation) => (operation.dependsOn?.length ?? 0) > 200)) throw new TransportError('invalid', 'HTTP 422')
          return accept(operations)
        },
      }),
    }).run()

    expect(report).toMatchObject({ rejected: 0, accepted: 351, error: null })
    expect(Math.max(...biggest)).toBeLessThanOrEqual(199)
    expect((await db.first<{ status: string }>('SELECT status FROM outbox WHERE operation_id = ?', [closing]))?.status).toBe('accepted')
  })

  it('une dépendance encore en attente reste citée', async () => {
    const { outbox } = await engineFixture()
    const first = await outbox.enqueue(undefined, { type: 'a', payload: {} })
    await outbox.enqueue(undefined, { type: 'b', dependsOn: [first], payload: {} })

    expect((await outbox.nextBatch(10))[1].dependsOn).toEqual([first])
  })
})

describe('un 429 pendant la découpe d’un lot refusé', () => {
  it('garde les réponses acquises : le passage suivant repart de là et finit, sans rejouer', async () => {
    const { db, outbox } = await engineFixture()
    for (let i = 0; i < 6; i++) await outbox.enqueue(undefined, { type: 'x', payload: {} })
    const sentAlone: string[] = []
    let allowed = 2

    const push: SyncTransport['push'] = async (operations) => {
      if (operations.length > 1) throw new TransportError('invalid', 'HTTP 422')
      if (allowed-- <= 0) throw new TransportError('server', 'HTTP 429')
      sentAlone.push(operations[0].operationId)
      return accept(operations)
    }
    const engine = new SyncEngine({ db, scopes: () => [], transport: fakeTransport({ push }) })

    const first = await engine.run()
    expect(first).toMatchObject({ accepted: 2, rejected: 0, error: 'server' })
    expect(await outbox.counts()).toMatchObject({ accepted: 2, pending: 4 })

    allowed = 100
    expect(await engine.run()).toMatchObject({ accepted: 4, error: null })
    expect(new Set(sentAlone).size).toBe(sentAlone.length)
    expect(await outbox.counts()).toMatchObject({ accepted: 6, pending: 0 })
  })
})

describe('renvoyer une opération', () => {
  it('deux appuis ne créent qu’une seule nouvelle opération', async () => {
    const { db, outbox, issues } = await engineFixture()
    const id = await outbox.enqueue(undefined, { type: 'tour.service.claim', payload: {} })
    await outbox.record([{ operationId: id, result: 'rejected', code: 'invalid', message: 'non' }])

    await Promise.all([issues.resend(id), issues.resend(id)])
    await issues.resend(id)

    expect(await outbox.counts()).toMatchObject({ pending: 1 })
    expect((await db.first<{ c: number }>('SELECT COUNT(*) AS c FROM outbox'))?.c).toBe(2)
  })
})
