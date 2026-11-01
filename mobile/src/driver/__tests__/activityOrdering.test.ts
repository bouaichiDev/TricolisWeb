import { SyncEngine } from '@/offline/syncEngine'
import { FakeServer } from '@/offline/testing/fakeServer'
import { activitiesDb, today } from '@/testing/activitiesFixture'
import { activityRow } from '@/testing/driverDb'

type F = Awaited<ReturnType<typeof activitiesDb>>

/** Une activité commencée puis terminée hors ligne : rend ses deux opérations. */
async function offline(f: F, type: string, from: string, to: string) {
  f.at(today(from))
  const start = await f.activities.commands.start(await f.state(), type)
  f.at(today(to))
  const view = (await f.state()).open.find((entry) => entry.type === type)!
  return { start, end: await f.activities.commands.end(view) }
}

describe('l’ordre des activités, sans cascade', () => {
  it('un début attend les fins en attente (ordre seul) ; une fin dépend toujours de son début', async () => {
    const f = await activitiesDb([activityRow('w1', 'work', today('07:00'), null)], today('08:00'))
    const pause = await offline(f, 'break', '08:00', '08:10')
    const wait = await offline(f, 'waiting', '08:20', '08:30')

    const [startPause, endPause, startWait, endWait] = await f.outbox.nextBatch(5)
    expect(startPause).toMatchObject({ operationId: pause.start, dependsOn: [], waitsFor: [] })
    expect(endPause).toMatchObject({ operationId: pause.end, dependsOn: [pause.start], waitsFor: [] })
    expect(startWait).toMatchObject({ operationId: wait.start, dependsOn: [], waitsFor: [pause.end] })
    expect(endWait).toMatchObject({ operationId: wait.end, dependsOn: [wait.start], waitsFor: [] })
  })

  it('un refus du premier laisse intactes la suivante et les autres : S1 refusé, F1 rejetée, S2 F2 S3 acceptés', async () => {
    const f = await activitiesDb([activityRow('w1', 'work', today('07:00'), null)], today('08:00'))
    const one = await offline(f, 'break', '08:00', '08:10')
    const two = await offline(f, 'waiting', '08:20', '08:30')
    f.at(today('08:40'))
    const three = await f.activities.commands.start(await f.state(), 'break')
    const server = new FakeServer()
    server.rejectFor.add(one.start)

    await new SyncEngine({ db: f.db, transport: server, scopes: () => [] }).run()

    const journal = new Map((await f.outbox.journal()).map((entry) => [entry.operationId, entry.status]))
    expect(journal.get(one.start)).toBe('rejected')
    expect(journal.get(one.end)).toBe('rejected')
    expect(server.applied.map((operation) => operation.operationId)).toEqual([two.start, two.end, three])
    expect(await f.outbox.counts()).toMatchObject({ pending: 0, accepted: 3, rejected: 2 })
  })

  it('la même suite coupée en deux passages : la fin rejetée sur l’appareil ne fait attendre personne', async () => {
    const f = await activitiesDb([activityRow('w1', 'work', today('07:00'), null)], today('08:00'))
    const one = await offline(f, 'break', '08:00', '08:10')
    const two = await offline(f, 'waiting', '08:20', '08:30')
    const server = new FakeServer()
    server.invalidFor.add(one.start)
    const engine = new SyncEngine({ db: f.db, transport: server, scopes: () => [] })

    await engine.run()
    await engine.run()

    expect(server.applied.map((operation) => operation.operationId)).toEqual([two.start, two.end])
    expect(await f.outbox.counts()).toMatchObject({ pending: 0, accepted: 2, rejected: 2 })
  })

  it('ne cite que les opérations encore en attente : une fin abandonnée n’est pas attendue', async () => {
    const f = await activitiesDb([activityRow('a2', 'break', today('11:00'), null)])
    const end = await f.activities.commands.end((await f.state()).open[0])
    await f.outbox.record([{ operationId: end, result: 'rejected', code: 'too_many_retries' }])

    await f.activities.commands.start({ ...(await f.state()), open: [] }, 'waiting')

    expect((await f.outbox.nextBatch(5))[0]).toMatchObject({ dependsOn: [], waitsFor: [], payload: { type: 'waiting' } })
  })
})
