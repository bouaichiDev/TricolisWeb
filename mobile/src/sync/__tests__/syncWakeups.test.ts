import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { SyncEngine, type SyncReport } from '@/offline/syncEngine'
import { FakeServer } from '@/offline/testing/fakeServer'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { manualTimers as timers } from '@/testing/manualTimers'

import { FOREGROUND_MS, SyncRunner } from '../syncRunner'

const report = (patch: Partial<SyncReport> = {}): SyncReport =>
  ({ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: null, ...patch })

const outbox = { counts: async () => ({ pending: 0, accepted: 0, rejected: 0, conflict: 0, resolved: 0 }), journal: async () => [], resolve: async () => undefined }

describe('réveil perdu', () => {
  async function setup() {
    const db = openNodeDb()
    await migrate(db)
    return { db, outbox: new Outbox(db), server: new FakeServer() }
  }

  it('une opération écrite pendant la réception d’un passage part dans un passage de plus', async () => {
    const { db, outbox: queue, server } = await setup()
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    let entered: () => void = () => undefined
    const inPull = new Promise<void>((resolve) => { entered = resolve })
    const bootstrap = server.bootstrap.bind(server)
    server.bootstrap = async (scope, after) => { entered(); await gate; return bootstrap(scope, after) }
    const runner = new SyncRunner({ engine: new SyncEngine({ db, transport: server, scopes: () => ['driver'] }), outbox: queue, onSessionEnd: () => undefined, schedule: timers().schedule })

    const first = runner.sync()
    await inPull
    await queue.enqueue(undefined, { type: 'scan', payload: {} })
    const second = runner.sync()
    release()
    await Promise.all([first, second])

    expect(await queue.counts()).toMatchObject({ pending: 0, accepted: 1 })
    expect(server.pushCalls).toBe(1)
  })

  it('deux demandes pendant un passage n’en font qu’un de plus', async () => {
    let runs = 0
    let release: () => void = () => undefined
    const runner = new SyncRunner({
      engine: { run: async () => { runs++; if (runs === 1) await new Promise<void>((resolve) => { release = resolve }); return report() } },
      outbox, onSessionEnd: () => undefined, schedule: timers().schedule,
    })

    const first = runner.sync()
    const others = [runner.sync(), runner.sync()]
    await Promise.resolve()
    release()
    await Promise.all([first, ...others])

    expect(runs).toBe(2)
  })

  it('deux échecs simultanés ne comptent qu’un délai, et aucune minuterie ne fuit', async () => {
    const clock = timers()
    const runner = new SyncRunner({ engine: { run: async () => report({ error: 'network' }) }, outbox, onSessionEnd: () => undefined, schedule: clock.schedule })

    await Promise.all([runner.sync(), runner.sync()])

    expect(clock.pending.map((timer) => timer.ms)).toEqual([2000])
    expect(clock.live()).toHaveLength(1)
  })

  it('un protocole trop ancien ne relance pas de reprises rapprochées', async () => {
    const clock = timers()
    const runner = new SyncRunner({ engine: { run: async () => report({ error: 'upgrade' }) }, outbox, onSessionEnd: () => undefined, schedule: clock.schedule })

    await runner.sync()

    expect(clock.pending).toEqual([])
    expect(runner.snapshot.lastReport?.error).toBe('upgrade')
  })
})

describe('minuterie de premier plan', () => {
  function setup() {
    const clock = timers()
    let runs = 0
    const runner = new SyncRunner({ engine: { run: async () => { runs++; return report() } }, outbox, onSessionEnd: () => undefined, schedule: clock.schedule })
    return { clock, runner, runs: () => runs }
  }

  it('tant que l’application est active, un passage toutes les 5 minutes', async () => {
    const { clock, runner, runs } = setup()
    runner.setForeground(true)
    expect(clock.live().map((timer) => timer.ms)).toEqual([FOREGROUND_MS])
    expect(FOREGROUND_MS).toBe(5 * 60_000)

    clock.fire(FOREGROUND_MS)
    await Promise.resolve()

    expect(runs()).toBe(1)
    expect(clock.live().map((timer) => timer.ms)).toEqual([FOREGROUND_MS])
  })

  it('s’arrête en arrière-plan et à la fin de session ; ne s’empile pas', () => {
    const { clock, runner } = setup()
    runner.setForeground(true)
    runner.setForeground(true)
    expect(clock.live()).toHaveLength(1)

    runner.setForeground(false)
    expect(clock.live()).toEqual([])

    runner.setForeground(true)
    runner.stop()
    expect(clock.live()).toEqual([])
  })
})
