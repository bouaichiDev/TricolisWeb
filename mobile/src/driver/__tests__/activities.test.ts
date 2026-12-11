import { SyncEngine } from '@/offline/syncEngine'
import { FakeServer } from '@/offline/testing/fakeServer'
import { activitiesDb, NOW, today } from '@/testing/activitiesFixture'
import { activityRow } from '@/testing/driverDb'

import { minutesOf } from '../activities/time'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

describe('déclarations du chauffeur sur l’appareil', () => {
  it('envoie une cible sans identifiant, avec une clé client UUID en minuscules', async () => {
    const f = await activitiesDb()
    await f.activities.commands.start(await f.state(), 'work')
    const server = new FakeServer()
    const engine = new SyncEngine({ db: f.db, transport: server, scopes: () => [] })

    const [operation] = await f.outbox.nextBatch(5)
    expect(operation).toMatchObject({ type: 'driver.activity.start', target: { type: 'driver_activity' }, dependsOn: [], payload: { type: 'work' } })
    expect(operation.target).toEqual({ type: 'driver_activity' })
    expect(operation.payload.activityId).toMatch(UUID)
    expect(operation.payload).not.toHaveProperty('tourId')

    await engine.run()
    expect(server.applied[0].target).toEqual({ type: 'driver_activity' })
  })

  it('une activité commencée existe tout de suite, en attente d’envoi ; une fin en attente la ferme', async () => {
    const f = await activitiesDb()
    await f.activities.commands.start(await f.state(), 'work')

    const [started] = (await f.state()).open
    expect(started).toMatchObject({ type: 'work', label: 'Service', start: NOW, end: null, pendingStart: true, provisional: true, officialMinutes: null })

    f.at(today('12:30'))
    await f.activities.commands.end(started)

    const state = await f.state()
    expect(state.open).toEqual([])
    expect(state.activities[0]).toMatchObject({ end: today('12:30'), pendingEnd: true, provisional: true, officialMinutes: null })
    expect(minutesOf(state.activities[0], f.clock())).toBe(30)
  })

  it('la fin dépend de son début en attente ; pas d’un début déjà accepté', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', today('08:00'), null)])
    const start = await f.activities.commands.start(await f.state(), 'break')
    const state = await f.state()
    const pause = state.open.find((view) => view.type === 'break')!
    const work = state.open.find((view) => view.type === 'work')!

    await f.activities.commands.end(pause)
    await f.activities.commands.end(work)

    const [, endPause, endWork] = await f.outbox.nextBatch(5)
    expect(endPause).toMatchObject({ type: 'driver.activity.end', dependsOn: [start], payload: { activityId: pause.activityId } })
    expect(endWork).toMatchObject({ dependsOn: [], payload: { activityId: work.activityId } })
  })

  it('une nouvelle pause attend la fin en attente de la précédente, sans en dépendre (chevauchement)', async () => {
    const f = await activitiesDb([activityRow('a2', 'break', today('11:00'), null)])
    const end = await f.activities.commands.end((await f.state()).open[0])

    await f.activities.commands.start(await f.state(), 'waiting')

    expect((await f.outbox.nextBatch(5))[1]).toMatchObject({ type: 'driver.activity.start', dependsOn: [], waitsFor: [end], payload: { type: 'waiting' } })
  })

  it('un double appui n’écrit qu’une déclaration, même sur un écran en retard', async () => {
    const f = await activitiesDb()
    const stale = await f.state()

    const first = await f.activities.commands.start(stale, 'work')
    expect(await f.activities.commands.start(stale, 'work')).toBe(first)
    const view = (await f.state()).open[0]
    const end = await f.activities.commands.end(view)
    expect(await f.activities.commands.end(view)).toBe(end)

    expect(await f.outbox.counts()).toMatchObject({ pending: 2 })
  })

  it('un envoi dont la réponse se perd est rejoué sans doublon', async () => {
    const f = await activitiesDb()
    await f.activities.commands.start(await f.state(), 'work')
    const server = new FakeServer()
    const engine = new SyncEngine({ db: f.db, transport: server, scopes: () => [] })
    server.failNext = 'lose-response'

    await engine.run()
    expect(await f.outbox.counts()).toMatchObject({ pending: 1 })
    await engine.run()

    expect(server.applied).toHaveLength(1)
    expect(await f.outbox.counts()).toMatchObject({ pending: 0, accepted: 1 })
  })

  it('refuse localement une seconde activité du même type et une exclusive pendant une autre', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', today('08:00'), null), activityRow('a2', 'break', today('11:00'), null)])
    const state = await f.state()

    await expect(f.activities.commands.start(state, 'work')).rejects.toThrow('« Service » est déjà en cours.')
    await expect(f.activities.commands.start(state, 'break')).rejects.toThrow('« Pause » est déjà en cours.')
    await expect(f.activities.commands.start(state, 'waiting')).rejects.toThrow('Terminez d’abord « Pause ».')
    await expect(f.activities.commands.start(state, 'inconnu')).rejects.toThrow('n’est pas proposé')

    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('refuse aussi l’exclusive quand l’écran est en retard sur un début tout juste écrit', async () => {
    const f = await activitiesDb()
    const stale = await f.state()
    await f.activities.commands.start(stale, 'break')

    await expect(f.activities.commands.start(stale, 'waiting')).rejects.toThrow('Terminez d’abord « Pause ».')
    expect(await f.outbox.counts()).toMatchObject({ pending: 1 })
  })
})
