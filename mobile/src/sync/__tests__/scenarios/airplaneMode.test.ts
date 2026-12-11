import { driverSettings, fieldDevice, timed } from '@/testing/fieldDevice'
import { FakeServer } from '@/offline/testing/fakeServer'
import { tourLine } from '@/testing/toursDb'

import { SyncRunner } from '../../syncRunner'

const START = new Date('2026-11-02T06:00:00Z').getTime()
const HOUR = 3_600_000
const KEEP_REAL = ['setTimeout', 'setInterval', 'setImmediate', 'clearTimeout', 'clearInterval', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance', 'hrtime'] as const

/** Une horloge simulée : seule `Date` est fausse ; les minuteries du déclencheur partent quand le test avance. */
function virtualTime() {
  const timers: { at: number; work: () => void; cancelled: boolean }[] = []
  return {
    now: () => Date.now(),
    schedule: (work: () => void, ms: number) => {
      const timer = { at: Date.now() + ms, work, cancelled: false }
      timers.push(timer)
      return () => { timer.cancelled = true }
    },
    /** Avance jusqu'à `target`, en lançant chaque minuterie à son heure et en attendant sa fin. */
    async runUntil(target: number, settled: () => Promise<void>) {
      for (;;) {
        const next = timers.filter((timer) => !timer.cancelled && timer.at <= target).sort((a, b) => a.at - b.at)[0]
        if (next === undefined) break
        jest.setSystemTime(next.at)
        next.cancelled = true
        next.work()
        await settled()
      }
      jest.setSystemTime(target)
    },
  }
}

const breathe = () => new Promise<void>((resolve) => { setImmediate(resolve) })

describe('scénario : mode avion pendant 8 h', () => {
  beforeEach(() => { jest.useFakeTimers({ now: START, doNotFake: [...KEEP_REAL] }) })
  afterEach(() => { jest.useRealTimers() })

  it('rien n’est perdu ni compté en refus ; tout part une fois au retour du réseau, dans l’ordre, à l’heure du geste', async () => {
    const server = new FakeServer()
    server.settings = driverSettings
    const lines = Array.from({ length: 48 }, (_, i) => tourLine(`OSP${i}`, 'T1', `B-${i}`, { preparation: 'prepared' }))
    server.catalog.set('driver', { tours: [{ id: 'T1', number: 'T-MOI', date: '2026-11-02', depotId: 'D1', status: 'planned' }], tourPackages: lines })
    const device = await fieldDevice(server)
    const time = virtualTime()
    const runner = new SyncRunner({ engine: device.engine, outbox: device.outbox, onSessionEnd: () => undefined, schedule: time.schedule, now: () => new Date(time.now()) })
    const settled = async () => { do { await breathe() } while (runner.snapshot.running) }
    runner.setForeground(true)
    await runner.sync()
    expect(server.pushCalls).toBe(0)

    // L'avion : un scan toutes les 10 minutes pendant 8 h, l'application active.
    device.network.online = false
    const passes = () => passCount
    let passCount = 0
    const run = device.engine.run.bind(device.engine)
    device.engine.run = () => { passCount++; return run() }

    const gestures: string[] = []
    for (let i = 0; i < 48; i++) {
      await time.runUntil(START + (i * 10 * 60_000), settled)
      const tour = (await device.driver.repository.detail('T1'))!
      gestures.push(await device.driver.commands.load(tour, tour.lines.find((line) => line.id === `OSP${i}`)!))
      runner.syncSoon()
    }
    await time.runUntil(START + 8 * HOUR, settled)

    // Rien n'est parti, rien n'est perdu, aucune tentative comptée : c'est le réseau, pas l'opération.
    expect(server.pushCalls).toBe(0)
    expect(await device.outbox.counts()).toMatchObject({ pending: 48, rejected: 0 })
    expect(await device.db.first('SELECT MAX(attempts) AS most FROM outbox')).toEqual({ most: 0 })
    // Le délai de reprise plafonné à 5 minutes borne les réveils : pas une panne toutes les 2 secondes pendant 8 h.
    expect(passes()).toBeLessThanOrEqual(8 * 12 + 15)
    expect(runner.snapshot.retryInMs).toBe(5 * 60_000)

    // Le réseau revient : NetInfo relance tout de suite.
    device.network.online = true
    await timed('48 opérations après 8 h hors ligne', () => runner.sync())

    expect(server.applied.map((op) => op.operationId)).toEqual(gestures)
    expect(new Set(server.applied.map((op) => op.operationId)).size).toBe(48)
    expect(await device.outbox.counts()).toMatchObject({ pending: 0, accepted: 48, rejected: 0 })
    expect(server.applied[0].occurredAtDevice).toBe(new Date(START).toISOString())
    expect(server.applied[47].occurredAtDevice).toBe(new Date(START + 47 * 10 * 60_000).toISOString())
    runner.stop()
  })
})
