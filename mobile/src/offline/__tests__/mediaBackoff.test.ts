import { DEFAULT_MEDIA_RETRY, mediaRetryDelay } from '../mediaBackoff'
import { SyncEngine } from '../syncEngine'
import { TransportError } from '../transport'
import { engineFixture, fakeTransport, SHA } from '@/testing/engineFixture'

const SECOND = 1000

async function setup() {
  const clock = { now: new Date('2026-11-03T08:00:00.000Z') }
  const context = await engineFixture(() => clock.now)
  const photo = async (n: number) => {
    const id = await context.outbox.enqueue(undefined, { type: 'tour.stop.proof', target: { type: 'tour', id: `T${n}` }, payload: {} })
    await context.media.add(undefined, { sha256: SHA(n), path: `file:///p${n}.jpg`, operationId: id })
    return id
  }
  const engine = (overrides: Parameters<typeof fakeTransport>[0]) => new SyncEngine({
    db: context.db, scopes: () => [], now: () => clock.now, random: () => 0.5, transport: fakeTransport(overrides),
  })
  const advance = (ms: number) => { clock.now = new Date(clock.now.getTime() + ms) }
  const row = (n: number) => context.db.first<{ failures: number; next_attempt_at: string | null; status: string }>('SELECT failures, next_attempt_at, status FROM media WHERE sha256 = ?', [SHA(n)])
  return { ...context, clock, photo, engine, advance, row }
}

describe('délai par fichier', () => {
  it('double à chaque échec, plafonné, avec une gigue qui reste sous le plafond', () => {
    const { baseMs, capMs } = DEFAULT_MEDIA_RETRY
    expect(mediaRetryDelay(1, () => 0.5)).toBe(baseMs)
    expect(mediaRetryDelay(2, () => 0.5)).toBe(2 * baseMs)
    expect(mediaRetryDelay(3, () => 0.5)).toBe(4 * baseMs)
    expect(mediaRetryDelay(1, () => 0)).toBe(baseMs * 0.8)
    expect(mediaRetryDelay(1, () => 1)).toBe(baseMs * 1.2)
    expect(mediaRetryDelay(40, () => 0.5)).toBe(capMs)
    expect(mediaRetryDelay(40, () => 1)).toBe(capMs)
  })
})

describe('un fichier en échec attend son heure', () => {
  it('une panne du serveur programme le prochain essai : pas tenté avant, tenté après', async () => {
    const { photo, engine, advance, row } = await setup()
    await photo(1)
    let tried = 0
    const pass = engine({ uploadMedia: async () => { tried++; throw new TransportError('server', 'HTTP 503') } })

    expect((await pass.run()).retried).toBe(1)
    expect(await row(1)).toEqual({ failures: 1, next_attempt_at: '2026-11-03T08:00:30.000Z', status: 'pending' })

    advance(29 * SECOND)
    // Rien à tenter : pas de reprise rapprochée pour un fichier dont l'heure n'est pas venue.
    expect((await pass.run()).retried).toBe(0)
    expect(tried).toBe(1)

    advance(2 * SECOND)
    await pass.run()
    expect(tried).toBe(2)
    expect((await row(1))?.failures).toBe(2)
  })

  it('ne retient que son opération et n’empêche pas les autres fichiers de partir', async () => {
    const { photo, engine, advance, outbox, media } = await setup()
    const stuck = await photo(1)
    const fine = await photo(2)
    const sent: string[] = []
    const pass = engine({
      uploadMedia: async ({ sha256 }) => {
        if (sha256 === SHA(1)) throw new TransportError('server', 'HTTP 500')
        sent.push(sha256)
        return { documentId: `doc-${sha256}` }
      },
    })

    expect(await pass.run()).toMatchObject({ accepted: 1, error: null })
    const next = await photo(3)
    advance(SECOND)
    await pass.run()

    expect(sent).toEqual([SHA(2), SHA(3)])
    expect((await outbox.journal()).map((entry) => [entry.operationId, entry.status])).toEqual([[next, 'accepted'], [fine, 'accepted'], [stuck, 'pending']])
    expect((await media.pending()).map((entry) => entry.sha256)).toEqual([SHA(1)])
  })

  it('un fichier jamais tenté passe devant ceux déjà en échec : plus de famine par le premier', async () => {
    const { photo, engine, advance } = await setup()
    for (let n = 1; n <= 4; n++) await photo(n)
    const order: string[] = []
    const pass = engine({ uploadMedia: async ({ sha256 }) => { order.push(sha256); throw new TransportError('server', 'HTTP 500') } })

    await pass.run()
    expect(order).toEqual([SHA(1), SHA(2), SHA(3)])
    advance(60 * SECOND)
    await pass.run()
    expect(order[3]).toEqual(SHA(4))
  })

  it('un délai dépassé (le fichier est peut-être en cause) est compté, les suivants sont tentés', async () => {
    const { photo, engine, row } = await setup()
    await photo(1)
    await photo(2)
    const pass = engine({
      uploadMedia: async ({ sha256 }) => {
        if (sha256 === SHA(1)) throw new TransportError('network', 'Le serveur ne répond pas.', 'timeout')
        return { documentId: 'doc' }
      },
    })

    await pass.run()

    expect((await row(1))?.failures).toBe(1)
    expect((await row(2))?.status).toBe('uploaded')
  })

  it('l’absence de réseau n’est pas comptée et laisse les médias pour ce passage', async () => {
    const { db, photo, engine, row } = await setup()
    const id = await photo(1)
    await photo(2)
    let tried = 0
    const pass = engine({ uploadMedia: async () => { tried++; throw new TransportError('network', 'Serveur injoignable.') } })

    await pass.run()
    await pass.run()

    expect(tried).toBe(2)
    expect(await row(1)).toMatchObject({ failures: 0, next_attempt_at: null })
    expect(await db.first('SELECT attempts FROM outbox WHERE operation_id = ?', [id])).toEqual({ attempts: 0 })
  })

  it('un 429 ne dit rien du fichier : pas compté, on laisse les médias pour ce passage', async () => {
    const { db, photo, engine, row } = await setup()
    const id = await photo(1)
    await photo(2)
    let tried = 0
    const pass = engine({ uploadMedia: async () => { tried++; throw new TransportError('server', 'HTTP 429', 'rate_limited') } })

    await pass.run()

    expect(tried).toBe(1)
    expect((await row(1))?.failures).toBe(0)
    expect(await db.first('SELECT attempts FROM outbox WHERE operation_id = ?', [id])).toEqual({ attempts: 0 })
  })

  it('un imprévu sur ce fichier finit aussi par se voir', async () => {
    const { photo, engine, row } = await setup()
    await photo(1)

    await engine({ uploadMedia: async () => { throw new Error('imprévu') } }).run()

    expect((await row(1))?.failures).toBe(1)
  })
})

describe('le temps passé sur les médias dans un passage est borné', () => {
  it('au-delà, le reste attend le passage suivant, sans rien compter ; les opérations ont lieu', async () => {
    const { photo, engine, advance, row, outbox } = await setup()
    for (let n = 1; n <= 5; n++) await photo(n)
    let uploads = 0
    const scan = await outbox.enqueue(undefined, { type: 'tour.package.load', target: { type: 'tour', id: 'T9' }, payload: {} })
    const pass = engine({ uploadMedia: async () => { uploads++; advance(100 * SECOND); return { documentId: 'doc' } } })

    const first = await pass.run()

    expect(uploads).toBe(2)
    expect(first).toMatchObject({ accepted: 3, retried: 3, error: null })
    expect(await row(3)).toMatchObject({ failures: 0, status: 'pending' })
    expect((await outbox.journal()).find((entry) => entry.operationId === scan)?.status).toBe('accepted')

    await pass.run()
    await pass.run()
    expect(uploads).toBe(5)
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 6 })
  })

  it('des délais dépassés de suite ne rallongent pas le passage : ni 200 × 120 s, ni au-delà du budget plus un envoi', async () => {
    const { photo, engine, advance, clock } = await setup()
    for (let n = 1; n <= 200; n++) await photo(n)
    const started = clock.now.getTime()

    await engine({ uploadMedia: async () => { advance(120 * SECOND); throw new TransportError('network', 'Le serveur ne répond pas.', 'timeout') } }).run()

    expect(clock.now.getTime() - started).toBeLessThanOrEqual(240 * SECOND)
  })
})
