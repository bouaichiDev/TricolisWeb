import { EntityCache } from '../cache'
import { migrate } from '../migrations'
import { SyncEngine } from '../syncEngine'
import { openNodeDb } from '../testing/nodeDb'
import { TransportError } from '../transport'
import { PagedServer } from '@/testing/pagedServer'

const SCOPE = 'depot:D1'
const coupure = () => new TransportError('network', 'Serveur injoignable.')

async function setup() {
  const db = openNodeDb()
  await migrate(db)
  return { db, server: new PagedServer(7, 2), clock: { now: new Date('2026-11-03T08:00:00.000Z') } }
}

describe('les autres périmètres', () => {
  it('avancent si l’un échoue pour une panne temporaire ; la panne reste signalée, sans purge', async () => {
    const { db, server, clock } = await setup()
    const other = new PagedServer(3, 2)
    server.beforePage = () => { throw new TransportError('server', 'HTTP 500') }
    const transport = {
      push: server.push.bind(server), uploadMedia: server.uploadMedia.bind(server),
      changes: (scope: string, since: string) => (scope === SCOPE ? server : other).changes(scope, since),
      bootstrap: (scope: string, after?: string | null) => (scope === SCOPE ? server : other).bootstrap(scope, after),
    }

    const report = await new SyncEngine({ db, transport, scopes: () => [SCOPE, 'driver'], now: () => clock.now }).run()

    expect(report.error).toBe('server')
    expect((await new EntityCache(db).inScope('package', 'driver')).length).toBe(3)
  })

  it.each(['auth', 'revoked', 'upgrade'] as const)('s’arrêtent sur une décision (%s)', async (kind) => {
    const { db, server, clock } = await setup()
    let others = 0
    server.beforePage = () => { throw new TransportError(kind) }
    const transport = {
      push: server.push.bind(server), uploadMedia: server.uploadMedia.bind(server), changes: server.changes.bind(server),
      bootstrap: (scope: string, after?: string | null) => {
        if (scope === 'driver') others++
        return server.bootstrap(scope, after)
      },
    }

    expect((await new SyncEngine({ db, transport, scopes: () => [SCOPE, 'driver'], now: () => clock.now }).run()).error).toBe(kind)
    expect(others).toBe(0)
  })

  it('s’arrêtent aussi quand le serveur est injoignable : inutile d’insister', async () => {
    const { db, server, clock } = await setup()
    let others = 0
    server.beforePage = () => { throw coupure() }
    const transport = {
      push: server.push.bind(server), uploadMedia: server.uploadMedia.bind(server), changes: server.changes.bind(server),
      bootstrap: (scope: string, after?: string | null) => {
        if (scope === 'driver') others++
        return server.bootstrap(scope, after)
      },
    }

    expect((await new SyncEngine({ db, transport, scopes: () => [SCOPE, 'driver'], now: () => clock.now }).run()).error).toBe('network')
    expect(others).toBe(0)
  })
})
