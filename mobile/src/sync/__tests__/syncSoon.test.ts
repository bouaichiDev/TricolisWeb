import type { SyncReport } from '@/offline/syncEngine'
import { manualTimers } from '@/testing/manualTimers'

import { DEBOUNCE_MS, MAX_WAIT_MS, SyncRunner } from '../syncRunner'

const report = (patch: Partial<SyncReport> = {}): SyncReport =>
  ({ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: null, ...patch })

const outbox = { counts: async () => ({ pending: 0, accepted: 0, rejected: 0, conflict: 0, resolved: 0 }), journal: async () => [], resolve: async () => undefined }

function setup(run: () => Promise<SyncReport> = async () => report()) {
  const clock = manualTimers()
  let at = 0
  let runs = 0
  const runner = new SyncRunner({
    engine: { run: () => { runs++; return run() } }, outbox, onSessionEnd: () => undefined, schedule: clock.schedule, now: () => new Date(at),
  })
  return { clock, runner, runs: () => runs, advance: (ms: number) => { at += ms } }
}

describe('passage après une écriture', () => {
  it('dix scans rapprochés ne font qu’un passage', async () => {
    const { clock, runner, runs, advance } = setup()
    for (let i = 0; i < 10; i++) { runner.syncSoon(); advance(100) }

    expect(runs()).toBe(0)
    expect(clock.live().map((timer) => timer.ms)).toEqual([DEBOUNCE_MS])
    clock.fire(DEBOUNCE_MS)
    await Promise.resolve()
    expect(runs()).toBe(1)
  })

  it('des scans en continu ne repoussent pas l’envoi au-delà de l’attente maximale', () => {
    const { clock, runner, advance } = setup()
    runner.syncSoon()
    advance(MAX_WAIT_MS - 1000)
    runner.syncSoon()

    expect(clock.live().map((timer) => timer.ms)).toEqual([1000])
  })

  it('une synchronisation demandée à la main part tout de suite et remplace l’attente', async () => {
    const { clock, runner, runs } = setup()
    runner.syncSoon()

    await runner.sync()

    expect(runs()).toBe(1)
    expect(clock.live()).toEqual([])
  })

  it('pendant un délai de reprise, une écriture n’insiste pas : le délai décide', async () => {
    const { clock, runner, runs } = setup(async () => report({ error: 'network' }))
    await runner.sync()

    runner.syncSoon()

    expect(runs()).toBe(1)
    expect(clock.live().map((timer) => timer.ms)).toEqual([2000])
  })

  it('passer en arrière-plan envoie tout de suite ce qui attendait', async () => {
    const { clock, runner, runs } = setup()
    runner.setForeground(true)
    runner.syncSoon()

    runner.setForeground(false)
    await Promise.resolve()

    expect(runs()).toBe(1)
    expect(clock.live()).toEqual([])
  })

  it('après la fin de session, plus rien ne part', async () => {
    const { clock, runner, runs } = setup()
    runner.stop()

    runner.syncSoon()

    expect(clock.live()).toEqual([])
    expect(runs()).toBe(0)
  })
})
