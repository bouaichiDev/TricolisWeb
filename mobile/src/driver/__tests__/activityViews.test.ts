import { activitiesDb, NOW, today, yesterday } from '@/testing/activitiesFixture'
import { activityRow, driverActivityRows } from '@/testing/driverDb'

import { activityActions } from '../activities/actions'
import { activitySettings } from '../activities/settings'

describe('activités vues de l’appareil', () => {
  it('montre ouverte une pause sans fin de la veille, que le chauffeur peut terminer', async () => {
    const f = await activitiesDb(driverActivityRows)
    const state = await f.state()

    expect(state.open).toHaveLength(1)
    expect(state.open[0]).toMatchObject({ type: 'break', start: yesterday('16:00'), end: null, provisional: false })
    await expect(f.activities.commands.start(state, 'break')).rejects.toThrow('déjà en cours')
    expect(activityActions(state)).toContainEqual(expect.objectContaining({ kind: 'end', role: 'break' }))

    await f.activities.commands.end(state.open[0])
    expect((await f.state()).open).toEqual([])
  })

  it('montre le refus du serveur : le début disparaît, le message reste jusqu’à la déclaration suivante', async () => {
    const f = await activitiesDb()
    const start = await f.activities.commands.start(await f.state(), 'work')
    const view = (await f.state()).open[0]
    await f.activities.commands.end(view)

    await f.outbox.record([{ operationId: start, result: 'rejected', code: 'invalid', message: 'Chevauchement.' }])

    const refused = await f.state()
    expect(refused.activities).toEqual([])
    // La fin, rejetée en cascade, ne cache pas la vraie raison.
    expect(refused.refused).toBe('Chevauchement.')

    await f.activities.commands.start(refused, 'work')
    expect((await f.state()).refused).toBeNull()
  })

  it('une fin refusée laisse l’activité ouverte, telle que servie', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', today('08:00'), null)])
    const end = await f.activities.commands.end((await f.state()).open[0])

    await f.outbox.record([{ operationId: end, result: 'rejected', code: 'not_found', message: 'Activité introuvable.' }])

    const state = await f.state()
    expect(state.open[0]).toMatchObject({ end: null, provisional: false })
    expect(state.refused).toBe('Activité introuvable.')
  })

  it('reprend la réponse acceptée pas encore redescendue, puis la liste servie', async () => {
    const f = await activitiesDb()
    const id = await f.activities.commands.start(await f.state(), 'work')
    const payload = (await f.outbox.nextBatch(1))[0].payload
    const row = { ...activityRow('a1', 'work', NOW, null), activityId: String(payload.activityId), version: 1 }

    await f.outbox.record([{ operationId: id, result: 'accepted', data: row, version: 1 }])
    expect((await f.state()).open[0]).toMatchObject({ provisional: false, pendingStart: false })

    await f.serve([{ ...row, officialEnd: today('12:10'), endedAt: today('12:10'), durationMinutes: 10, corrected: true, correctionReason: 'Saisie bureau', version: 3 }])
    expect((await f.state()).activities).toEqual([expect.objectContaining({ officialMinutes: 10, corrected: true, correctionReason: 'Saisie bureau' })])
  })

  it('n’y revient pas une fois sortie de la fenêtre servie', async () => {
    const f = await activitiesDb([], '2026-10-20T12:00:00.000Z')
    const id = await f.activities.commands.start(await f.state(), 'work')
    const payload = (await f.outbox.nextBatch(1))[0].payload
    await f.outbox.record([{ operationId: id, result: 'accepted', data: { ...activityRow('a1', 'work', '2026-10-20T12:00:00.000Z', null), activityId: String(payload.activityId) } }])

    f.at(NOW)

    expect((await f.state()).open).toEqual([])
  })

  it('remplace la liste à chaque téléchargement (instantané)', async () => {
    const f = await activitiesDb(driverActivityRows)

    await f.serve([])

    expect((await f.state()).activities).toEqual([])
  })

  it('propose les gestes de l’instant, sans jamais les retirer pour un rappel', async () => {
    const f = await activitiesDb()
    const offDuty = activityActions(await f.state())
    expect(offDuty.map((action) => [action.kind, action.role])).toEqual([['start', 'work']])

    await f.serve([activityRow('a1', 'work', today('01:00'), null)])
    const late = activityActions(await f.state())
    expect(late.filter((action) => action.kind === 'start')).toEqual([
      expect.objectContaining({ role: 'break', disabled: false }), expect.objectContaining({ code: 'waiting', role: 'other', disabled: false }),
    ])

    await f.serve([activityRow('a1', 'work', today('01:00'), null), activityRow('a2', 'break', today('11:00'), null)])
    expect(activityActions(await f.state()).find((action) => action.code === 'waiting')).toMatchObject({ kind: 'start', disabled: true })
  })

  it('lit les codes dans les réglages, renommés ou non ; ne devine pas un service ambigu', async () => {
    const f = await activitiesDb()
    await f.settings({ activities: [{ code: 'shift', label: 'Tournée', exclusive: false, role: 'work' }, { code: 'hold', label: 'Quai', exclusive: true, role: null }, { code: 'rest', label: 'Repos', exclusive: true, role: 'break' }] })

    const state = await f.state()
    expect(state.settings).toMatchObject({ work: 'shift', break: 'rest' })
    await f.activities.commands.start(state, 'shift')
    expect((await f.outbox.nextBatch(1))[0].payload.type).toBe('shift')

    expect(activitySettings({ statuses: [], transitions: [], settings: { activities: [{ code: 'a', label: 'A', exclusive: false }, { code: 'b', label: 'B', exclusive: false }] } })).toMatchObject({ work: null, break: null })
    expect(activitySettings(null)).toMatchObject({ types: [], work: null, break: null, breaks: null })
  })
})
