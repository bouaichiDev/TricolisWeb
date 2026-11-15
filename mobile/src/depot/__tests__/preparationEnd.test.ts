import { FINISH } from '@/depot/tours/preparationEnd'
import { EntityCache } from '@/offline/cache'
import { toursDb } from '@/testing/toursDb'

describe('fin de préparation et quai', () => {
  it('sert les quais actifs du dépôt, par code', async () => {
    const { db, repository } = await toursDb()
    await db.transaction((tx) => new EntityCache(db).applyRows(tx, {
      depotDocks: [{ id: 'Q2', depotId: 'D1', code: 'Q2', name: 'Quai sud' }, { id: 'Q1', depotId: 'D1', code: 'Q1', name: 'Quai nord' }],
    }, 'depot:D1'))

    expect((await repository.docks('D1')).map((dock) => dock.code)).toEqual(['Q1', 'Q2'])
  })

  it('écrit la fin avec le quai choisi, montrée en attente jusqu’à l’envoi', async () => {
    const { commands, outbox, view } = await toursDb()

    await commands.finish(await view(), 'Q1')

    const [operation] = await outbox.ofTypes(undefined, [FINISH], ['pending'])
    expect(operation?.payload).toEqual({ tourId: 'T1', dockId: 'Q1' })
    expect((await view()).finishing).toEqual({ dockId: 'Q1' })
    expect((await view()).ended).toBeNull()
  })

  it('lit la fin servie par le serveur, et rien d’une ligne sans fin', async () => {
    const { db, view } = await toursDb()
    const row = (id: string, number: string, extra: Record<string, unknown> = {}) => ({ id, number, date: '2026-10-31', depotId: 'D1', plannedStartAt: null, plannedEndAt: null, status: 'planned', driver: null, vehicle: null, ...extra })
    // La liste des tournées arrive entière : les deux, l'une portant sa fin de préparation.
    await db.transaction((tx) => new EntityCache(db).applyRows(tx, {
      tours: [row('T1', 'T-JOUR', { preparation: { finishedAt: '2026-11-15T08:00:00Z', remaining: 1, dock: { id: 'Q1', code: 'Q1', name: 'Quai nord' } } }), row('T2', 'T-DEMAIN')],
    }, 'depot:D1'))

    expect((await view()).ended).toEqual({ finishedAt: '2026-11-15T08:00:00Z', remaining: 1, dock: { id: 'Q1', code: 'Q1', name: 'Quai nord' } })
    expect((await view('T2')).ended).toBeNull()
  })
})
