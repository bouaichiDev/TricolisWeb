import type { SessionState } from '@/auth/session'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import type { Issue } from '@/offline/outboxIssues'
import { SyncEngine, type SyncReport } from '@/offline/syncEngine'
import { FakeServer } from '@/offline/testing/fakeServer'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { backgroundPass } from '../backgroundPass'
import { IssueQueue } from '../issueQueue'

const report = (patch: Partial<SyncReport> = {}): SyncReport =>
  ({ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: null, ...patch })

function session(state: SessionState, afterRestore: SessionState = state) {
  const calls = { restored: 0, ended: [] as string[] }
  const value = {
    current: state,
    restore: async () => { calls.restored++; value.current = afterRestore },
    end: async (reason: string) => { calls.ended.push(reason) },
  }
  return { value, calls }
}

const signedIn = { status: 'signedIn', profile: {} } as SessionState
const signedOut = { status: 'signedOut', notice: null, error: null, pending: 0 } as SessionState

describe('passage en arrière-plan', () => {
  it('relit la session au réveil puis synchronise', async () => {
    const { value, calls } = session({ status: 'loading' }, signedIn)
    let runs = 0

    const outcome = await backgroundPass({ session: value, engine: { run: async () => { runs++; return report() } }, online: async () => true })

    expect(outcome).toBe('done')
    expect(calls.restored).toBe(1)
    expect(runs).toBe(1)
  })

  it.each([
    ['session fermée', signedOut, true],
    ['hors ligne', signedIn, false],
  ])('ne fait rien : %s', async (_label, state, online) => {
    let runs = 0

    const outcome = await backgroundPass({ session: session(state).value, engine: { run: async () => { runs++; return report() } }, online: async () => online })

    expect(outcome).toBe('skipped')
    expect(runs).toBe(0)
  })

  it('un jeton refusé termine la session, une panne est rendue au système', async () => {
    const expired = session(signedIn)
    expect(await backgroundPass({ session: expired.value, engine: { run: async () => report({ error: 'auth' }) }, online: async () => true })).toBe('failed')
    expect(expired.calls.ended).toEqual(['expired'])

    expect(await backgroundPass({ session: session(signedIn).value, engine: { run: async () => report({ error: 'network' }) }, online: async () => true })).toBe('failed')
  })

  it('deux contextes qui se croisent (pas de verrou commun) : le serveur applique chaque opération une fois', async () => {
    const db = openNodeDb()
    await migrate(db)
    const outbox = new Outbox(db)
    const server = new FakeServer()
    for (let i = 0; i < 5; i++) await outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    const engine = () => new SyncEngine({ db, transport: server, scopes: () => [] })

    await Promise.all([engine().run(), engine().run()])

    expect(server.applied).toHaveLength(5)
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 5 })
  })
})

describe('garder pour plus tard', () => {
  const issue = (operationId: string) => ({ operationId, type: 't', status: 'rejected', occurredAt: '', payload: {}, context: {}, code: null, message: null, current: null, media: [], retryAt: null, resendable: true, dismissible: true }) as Issue

  function setup(ids: string[]) {
    const stored = new Map<string, unknown>()
    const settings = { get: async <T>(key: string) => (stored.get(key) as T) ?? null, set: async (key: string, value: unknown) => { stored.set(key, value) } }
    const source = { ids, list: async () => source.ids.map(issue), dismiss: async () => undefined, resend: async () => 'n', retryNow: async () => undefined }
    return { source, stored, queue: new IssueQueue(source, settings) }
  }

  it('la laisse dans la liste, après les autres, sans l’envoyer', async () => {
    const { queue } = setup(['a', 'b', 'c'])

    await queue.defer('a')

    expect((await queue.list()).map((entry) => [entry.operationId, entry.deferred])).toEqual([['b', false], ['c', false], ['a', true]])
  })

  it('oublie celles qui ne sont plus à traiter', async () => {
    const { queue, source, stored } = setup(['a', 'b'])
    await queue.defer('a')

    source.ids = ['b']
    await queue.defer('b')

    expect(stored.get('issues.deferred')).toEqual(['b'])
  })
})
