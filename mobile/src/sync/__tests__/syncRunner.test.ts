import type { SyncReport } from '@/offline/syncEngine'

import type { Profile } from '@/auth/types'

import { scopesFor } from '../scopes'
import { SyncRunner } from '../syncRunner'

const report = (patch: Partial<SyncReport> = {}): SyncReport =>
  ({ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: null, ...patch })

function setup(reports: SyncReport[], run: () => Promise<SyncReport> = async () => reports.shift() ?? report()) {
  const scheduled: number[] = []
  const ended: string[] = []
  const runner = new SyncRunner({
    engine: { run },
    outbox: { counts: async () => ({ pending: 2, accepted: 5, rejected: 0, conflict: 1, resolved: 0 }), journal: async () => [], resolve: async () => undefined },
    onSessionEnd: (reason) => ended.push(reason),
    schedule: (_work, ms) => { scheduled.push(ms); return () => undefined },
  })
  return { runner, scheduled, ended }
}

describe('déclenchement de la synchronisation', () => {
  it('relit les compteurs de l’outbox après un passage', async () => {
    const { runner } = setup([report({ pushed: 3, accepted: 3 })])

    await runner.sync()

    expect(runner.snapshot.counts).toEqual({ pending: 2, accepted: 5, rejected: 0, conflict: 1, resolved: 0 })
    expect(runner.snapshot.lastSyncAt).not.toBeNull()
  })

  it('réseau coupé : nouvelle tentative de plus en plus espacée', async () => {
    const { runner, scheduled } = setup([report({ error: 'network' }), report({ error: 'network' })])

    await runner.sync()
    await runner.sync()

    expect(scheduled).toEqual([2000, 4000])
    expect(runner.snapshot.lastSyncAt).toBeNull()
  })

  it('accès fermé : la session se termine et plus rien n’est tenté', async () => {
    const { runner, scheduled, ended } = setup([report({ error: 'revoked' })])

    await runner.sync()

    expect(ended).toEqual(['revoked'])
    expect(scheduled).toEqual([])
    expect(await runner.sync()).toBeNull()
  })

  it('reprend après une nouvelle connexion', async () => {
    const { runner } = setup([report({ error: 'revoked' }), report({ pushed: 1, accepted: 1 })])
    await runner.sync()

    runner.resume()

    expect(await runner.sync()).toMatchObject({ accepted: 1 })
  })

  it('un périmètre par dépôt, plus la tournée', () => {
    const profile = { spaces: ['depot', 'driver'], depots: [{ id: 'A' }, { id: 'B' }] } as unknown as Profile

    expect(scopesFor({ status: 'signedIn', profile })).toEqual(['depot:A', 'depot:B', 'driver'])
    expect(scopesFor({ status: 'loading' })).toEqual([])
  })

  it('jeton expiré : la session se termine comme expirée', async () => {
    const { runner, ended } = setup([report({ error: 'auth' })])

    await runner.sync()

    expect(ended).toEqual(['expired'])
  })

  it('une panne imprévue du moteur ne bloque pas l’écran : nouvelle tentative programmée', async () => {
    const { runner, scheduled } = setup([], async () => { throw new SyntaxError('HTML') })

    await runner.sync()

    expect(runner.snapshot.running).toBe(false)
    expect(runner.snapshot.lastReport?.error).toBe('network')
    expect(scheduled).toEqual([2000])
  })
})
