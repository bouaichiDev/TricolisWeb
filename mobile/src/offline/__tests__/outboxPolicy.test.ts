import { EntityCache } from '../cache'
import { MediaStore } from '../media'
import { migrate } from '../migrations'
import { GIVE_UP_DAYS, MAX_RETRIES, Outbox, PARK_MS } from '../outbox'
import { SyncEngine } from '../syncEngine'
import { FakeServer } from '../testing/fakeServer'
import { openNodeDb } from '../testing/nodeDb'

const heartbeat = { type: 'device.heartbeat', payload: {} }

async function setup() {
  const db = openNodeDb()
  await migrate(db)
  const clock = { now: new Date('2026-11-01T08:00:00Z') }
  const now = () => clock.now
  const advance = (ms: number) => { clock.now = new Date(clock.now.getTime() + ms) }
  return { db, clock, advance, now, outbox: new Outbox(db, now), media: new MediaStore(db), cache: new EntityCache(db), server: new FakeServer() }
}

const DAY = 86_400_000

describe('rétention transitive : une opération retenue retient toute sa descendance', () => {
  it('ni l’enfant ni le petit-enfant d’une opération dont le média attend ne partent ; les autres, si', async () => {
    const { outbox, media, server, db, now } = await setup()
    const a = await outbox.enqueue(undefined, { type: 'a', payload: {} })
    await media.add(undefined, { sha256: 'sha', path: 'p', operationId: a })
    const b = await outbox.enqueue(undefined, { type: 'b', payload: {}, dependsOn: [a] })
    const c = await outbox.enqueue(undefined, { type: 'c', payload: {}, dependsOn: [b] })
    await outbox.enqueue(undefined, { type: 'w', payload: {}, waitsFor: [c] })
    await outbox.enqueue(undefined, { type: 'x', payload: {} })

    expect((await outbox.nextBatch(10)).map((op) => op.type)).toEqual(['x'])

    server.refuseMedia.add('sha')
    await new SyncEngine({ db, transport: server, scopes: () => [], now }).run()

    expect(server.applied.map((op) => op.type)).toEqual(['x'])
    expect(await db.first('SELECT attempts FROM outbox WHERE operation_id = ?', [c])).toEqual({ attempts: 0 })
  })

  it('la lecture reste plafonnée à la limite demandée, malgré les retenues', async () => {
    const { outbox, media } = await setup()
    for (let i = 0; i < 3; i++) {
      const id = await outbox.enqueue(undefined, { type: 'photo', payload: {} })
      await media.add(undefined, { sha256: `s${i}`, path: 'p', operationId: id })
    }
    for (let i = 0; i < 5; i++) await outbox.enqueue(undefined, heartbeat)

    expect(await outbox.nextBatch(2)).toHaveLength(2)
  })
})

describe('refus temporaires : jamais définitifs à cause d’un compteur', () => {
  const refuse = async (outbox: Outbox, id: string, code: string, times: number) => {
    for (let i = 0; i < times; i++) await outbox.record([{ operationId: id, result: 'retry', code }])
  }

  it.each(['reserved', 'server_error', 'dependency_pending'])('%s : trop de refus la laissent en attente, à l’écart de la file', async (code) => {
    const { outbox, advance } = await setup()
    const id = await outbox.enqueue(undefined, heartbeat)
    const next = await outbox.enqueue(undefined, heartbeat)

    await refuse(outbox, id, code, MAX_RETRIES)

    expect(await outbox.counts()).toMatchObject({ pending: 2, rejected: 0 })
    // Mise à l'écart : elle ne bloque plus celles qui la suivent, et revient après le délai.
    expect((await outbox.nextBatch(5)).map((op) => op.operationId)).toEqual([next])
    advance(PARK_MS + 1)
    expect((await outbox.nextBatch(5)).map((op) => op.operationId)).toEqual([id, next])
  })

  it('ce qui dépend d’une opération à l’écart reste retenu avec elle', async () => {
    const { outbox } = await setup()
    const id = await outbox.enqueue(undefined, heartbeat)
    await outbox.enqueue(undefined, { ...heartbeat, dependsOn: [id] })

    await refuse(outbox, id, 'server_error', MAX_RETRIES)

    expect(await outbox.nextBatch(5)).toEqual([])
  })

  it('n’abandonne qu’au bout de plusieurs jours de refus continus, et le dit', async () => {
    const { outbox, advance } = await setup()
    const id = await outbox.enqueue(undefined, heartbeat)
    await refuse(outbox, id, 'server_error', 1)

    advance((GIVE_UP_DAYS - 1) * DAY)
    await refuse(outbox, id, 'server_error', MAX_RETRIES)
    expect(await outbox.counts()).toMatchObject({ pending: 1, rejected: 0 })

    advance(2 * DAY)
    await refuse(outbox, id, 'server_error', 1)
    expect(await outbox.counts()).toMatchObject({ pending: 0, rejected: 1 })
    expect((await outbox.journal())[0].message).toBe('Refusée après trop de tentatives.')
  })

  it('`held` ne compte ni dans les tentatives ni dans la durée', async () => {
    const { outbox, advance } = await setup()
    const id = await outbox.enqueue(undefined, heartbeat)

    await refuse(outbox, id, 'held', MAX_RETRIES + 5)
    advance((GIVE_UP_DAYS + 1) * DAY)
    await refuse(outbox, id, 'held', 1)

    expect(await outbox.counts()).toMatchObject({ pending: 1, rejected: 0 })
    expect((await outbox.nextBatch(1)).map((op) => op.operationId)).toEqual([id])
  })
})

describe('purge des opérations acceptées', () => {
  const accepted = async (outbox: Outbox, op: Parameters<Outbox['enqueue']>[1]) => {
    const id = await outbox.enqueue(undefined, op)
    await outbox.record([{ operationId: id, result: 'accepted' }])
    return id
  }

  it('retire celles qui ont dépassé la rétention, pas les récentes ni les autres statuts', async () => {
    const { outbox, advance } = await setup()
    await accepted(outbox, heartbeat)
    const refused = await outbox.enqueue(undefined, heartbeat)
    await outbox.record([{ operationId: refused, result: 'rejected', code: 'invalid' }])
    await outbox.enqueue(undefined, heartbeat)
    advance(8 * DAY)
    await accepted(outbox, heartbeat)

    expect(await outbox.purgeAccepted()).toBe(1)
    expect(await outbox.counts()).toMatchObject({ accepted: 1, rejected: 1, pending: 1 })
  })

  it('par tranches : un gros arriéré ne bloque pas la base d’un seul coup', async () => {
    const { outbox, advance } = await setup()
    for (let i = 0; i < 5; i++) await accepted(outbox, heartbeat)
    advance(8 * DAY)

    expect(await outbox.purgeAccepted(7, 2)).toBe(2)
    expect(await outbox.counts()).toMatchObject({ accepted: 3 })
  })

  it('garde une opération acceptée tant que son fichier n’est pas effacé de l’appareil', async () => {
    const { outbox, media, advance } = await setup()
    const id = await accepted(outbox, heartbeat)
    await media.add(undefined, { sha256: 'sha', path: 'p', operationId: id })
    await media.markUploaded('sha', 'DOC')
    advance(8 * DAY)

    expect(await outbox.purgeAccepted()).toBe(0)

    await media.markPurged('sha')
    expect(await outbox.purgeAccepted()).toBe(1)
  })

  it('une acceptée qui a remplacé un refus reste tant que l’entité est sur l’appareil : le vieux refus ne revient pas à l’écran', async () => {
    const { outbox, cache, db, advance } = await setup()
    const target = { type: 'tour', id: 'T1' }
    await db.transaction((tx) => cache.put(tx, 'tour', { id: 'T1' }, 'driver'))
    const refused = await outbox.enqueue(undefined, { type: 'tour.depart', target, payload: {} })
    await outbox.record([{ operationId: refused, result: 'rejected', code: 'invalid' }])
    await accepted(outbox, { type: 'tour.depart', target, payload: {} })
    await accepted(outbox, { type: 'tour.package.load', target: { type: 'tour', id: 'T9' }, payload: {} })
    advance(8 * DAY)

    expect(await outbox.purgeAccepted()).toBe(1)
    expect((await outbox.forTarget(undefined, target, ['rejected', 'accepted'])).at(-1)?.status).toBe('accepted')

    await db.transaction((tx) => cache.dropScope(tx, 'driver'))
    expect(await outbox.purgeAccepted()).toBe(1)
  })

  it('une opération qui dépendait d’une acceptée purgée part quand même', async () => {
    const { outbox, server, db, advance, now } = await setup()
    const first = await accepted(outbox, heartbeat)
    server.journal.set(first, { operationId: first, result: 'accepted' })
    advance(8 * DAY)
    await outbox.purgeAccepted()
    await outbox.enqueue(undefined, { ...heartbeat, dependsOn: [first] })

    await new SyncEngine({ db, transport: server, scopes: () => [], now }).run()

    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 1 })
  })

  it('l’index de cible sert bien les lectures par cible et leur tri', async () => {
    const { db } = await setup()
    const plan = await db.all<{ detail: string }>("EXPLAIN QUERY PLAN SELECT operation_id FROM outbox WHERE target_type = 'tour' AND target_id = 'T1' AND status IN ('pending', 'accepted') ORDER BY seq")

    expect(plan.map((row) => row.detail).join(' ')).toContain('outbox_target')
    expect(plan.map((row) => row.detail).join(' ')).not.toContain('TEMP B-TREE')
  })
})
