import { httpTransport } from '../httpTransport'
import { SyncEngine } from '../syncEngine'
import { engineFixture } from '@/testing/engineFixture'

const transport = (fetchFn: typeof fetch) => httpTransport({ baseUrl: 'http://x', token: async () => 't', fetchFn })
const json = (value: unknown) => JSON.stringify(value)
const setup = engineFixture

describe('le serveur s’arrête sur son budget de temps', () => {
  const answering = (answer: (operations: { operationId: string }[], call: number) => unknown[]) => {
    const calls: number[] = []
    const fetchFn = (async (url: string, init: RequestInit) => {
      if (!url.includes('sync/operations')) return new Response(json({ entities: {}, cursor: 'c' }))
      const { operations } = JSON.parse(String(init.body)) as { operations: { operationId: string }[] }
      calls.push(operations.length)
      return new Response(json({ results: answer(operations, calls.length) }))
    }) as unknown as typeof fetch
    return { calls, fetchFn }
  }

  it('le lot a avancé et le reste est seulement retenu : il repart dans le même passage, sans panne ni attente', async () => {
    const { db, outbox } = await setup()
    for (let i = 0; i < 5; i++) await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    const { calls, fetchFn } = answering((operations) => operations.map((operation, index) => (index < 2
      ? { operationId: operation.operationId, result: 'accepted' }
      : { operationId: operation.operationId, result: 'retry', code: 'held' })))

    const report = await new SyncEngine({ db, transport: transport(fetchFn), scopes: () => [] }).run()

    expect(calls).toEqual([5, 3, 1])
    expect(report).toMatchObject({ pushed: 5, accepted: 5, retried: 0, error: null })
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 5 })
    expect(await db.first('SELECT MAX(attempts) AS most FROM outbox')).toEqual({ most: 1 })
  })

  it('tout est retenu, rien n’avance : le passage s’arrête au lieu de boucler', async () => {
    const { db, outbox } = await setup()
    await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    const { calls, fetchFn } = answering((operations) => operations.map((operation) => ({ operationId: operation.operationId, result: 'retry', code: 'held' })))

    const report = await new SyncEngine({ db, transport: transport(fetchFn), scopes: () => [] }).run()

    expect(calls).toEqual([1])
    expect(report.retried).toBe(1)
  })

  it('un refus temporaire propre à une opération arrête toujours le passage', async () => {
    const { db, outbox } = await setup()
    for (let i = 0; i < 3; i++) await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    const { calls, fetchFn } = answering((operations) => operations.map((operation, index) => ({
      operationId: operation.operationId,
      ...(index === 0 ? { result: 'accepted' } : index === 1 ? { result: 'retry', code: 'reserved' } : { result: 'retry', code: 'held' }),
    })))

    const report = await new SyncEngine({ db, transport: transport(fetchFn), scopes: () => [] }).run()

    expect(calls).toEqual([3])
    expect(report).toMatchObject({ accepted: 1, retried: 2 })
  })
})

describe('le protocole accompagne chaque route de synchronisation', () => {
  const seen = () => {
    const calls: { url: string; init: RequestInit }[] = []
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return new Response(json({ entities: {}, upserts: {}, cursor: 'c', data: { documentId: 'd' } }))
    }) as unknown as typeof fetch
    return { calls, fetchFn }
  }

  it('sur les lectures', async () => {
    const { calls, fetchFn } = seen()
    const sync = transport(fetchFn)

    await sync.bootstrap('driver')
    await sync.changes('driver', 'c1')

    expect(calls.map((call) => new URL(call.url).searchParams.get('protocol'))).toEqual(['1', '1'])
  })

  it('sur les médias', async () => {
    const { calls, fetchFn } = seen()

    await httpTransport({ baseUrl: 'http://x', token: async () => 't', fetchFn, filePart: (uri) => ({ uri, bytes: async () => new Uint8Array() }) as never }).uploadMedia({ sha256: 'a'.repeat(64), path: 'file:///a.jpg', operationId: 'o1', size: 1 })

    expect((calls[0].init.body as FormData).get('protocol')).toBe('1')
  })
})
