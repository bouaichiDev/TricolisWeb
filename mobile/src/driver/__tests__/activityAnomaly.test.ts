import { activitiesDb, NOW, today as at, yesterday as dayBefore } from '@/testing/activitiesFixture'
import { activityRow } from '@/testing/driverDb'

import { activityAnomaly } from '../activities/anomaly'
import { breakReminder } from '../activities/breakReminder'
import { daySummaries } from '../activities/summary'

type Rows = Parameters<typeof activitiesDb>[0]

/** L'anomalie de la première activité, calculée sur l'appareil. */
async function anomaly(rows: Rows, now = NOW, settings?: Record<string, unknown>) {
  const f = await activitiesDb(rows, now)
  if (settings !== undefined) await f.settings(settings)
  const state = await f.state()
  return activityAnomaly(state.activities[0], state.settings, new Date(now))
}

describe('anomalie d’une activité (miroir d’ActivityAnomaly)', () => {
  it('une pause encore ouverte commencée la veille', async () => {
    expect(await anomaly([activityRow('a1', 'break', dayBefore('22:00'), null)], at('00:10'))).toBe('open_overnight')
  })

  it('une pause close au-delà du seuil, pas celle qui l’atteint', async () => {
    expect(await anomaly([activityRow('a1', 'break', at('09:00'), at('11:01'))])).toBe('long_break')
    expect(await anomaly([activityRow('a1', 'break', at('09:00'), at('11:00'))])).toBeNull()
  })

  it('une pause ouverte dont le temps écoulé dépasse le seuil', async () => {
    expect(await anomaly([activityRow('a1', 'break', at('09:30'), null)])).toBe('long_break')
    expect(await anomaly([activityRow('a1', 'break', at('10:30'), null)])).toBeNull()
  })

  it('suit le seuil en cache, hors ligne ; sans seuil servi, seule l’ouverture de nuit se calcule', async () => {
    const rows = [activityRow('a1', 'break', at('09:00'), at('09:45'))]

    expect(await anomaly(rows)).toBeNull()
    expect(await anomaly(rows, NOW, { anomalies: { longBreakMinutes: 30 } })).toBe('long_break')
    expect(await anomaly(rows, NOW, { anomalies: { longBreakMinutes: 0 } })).toBeNull()
    expect(await anomaly([activityRow('a1', 'break', dayBefore('09:00'), null)], NOW, { anomalies: null })).toBe('open_overnight')
  })

  it('une courte pause à cheval sur minuit n’est pas un oubli', async () => {
    expect(await anomaly([activityRow('a1', 'break', dayBefore('23:50'), null)], at('00:10'))).toBeNull()
  })

  it('une activité close et corrigée a été relue ; encore ouverte, l’alerte demeure', async () => {
    const reviewed = { corrected: true, source: 'backoffice', timeSource: 'backoffice' } as const
    expect(await anomaly([activityRow('a1', 'break', dayBefore('09:00'), dayBefore('14:00'), reviewed)])).toBeNull()
    expect(await anomaly([activityRow('a1', 'break', dayBefore('09:00'), null, reviewed)])).toBe('open_overnight')
  })

  it('l’attente : la nuit oui, la durée non ; le service, jamais', async () => {
    expect(await anomaly([activityRow('a1', 'waiting', dayBefore('16:00'), null)])).toBe('open_overnight')
    expect(await anomaly([activityRow('a1', 'waiting', at('06:00'), at('11:00'))])).toBeNull()
    expect(await anomaly([activityRow('a1', 'work', dayBefore('20:00'), null)])).toBeNull()
  })

  it('une fin en attente d’envoi ferme l’alerte d’une nuit, sans attendre le serveur', async () => {
    const f = await activitiesDb([activityRow('a1', 'break', dayBefore('23:00'), null)], at('00:10'))
    const before = await f.state()
    expect(activityAnomaly(before.activities[0], before.settings, f.clock())).toBe('open_overnight')

    await f.activities.commands.end(before.open[0])

    const after = await f.state()
    expect(activityAnomaly(after.activities[0], after.settings, f.clock())).toBeNull()
  })

  it('suit les codes des réglages quand ils sont renommés', async () => {
    const types = [
      { code: 'service', label: 'Service', exclusive: false, role: 'work' },
      { code: 'repos', label: 'Repos', exclusive: true, role: 'break' },
    ]

    expect(await anomaly([activityRow('a1', 'repos', dayBefore('10:00'), null)], NOW, { activities: types })).toBe('open_overnight')
  })
})

describe('pauses courtes (miroir de BreakRule)', () => {
  it('compte à part celles du compteur dans le rappel, toutes dans le jour', async () => {
    const f = await activitiesDb([
      activityRow('a1', 'work', at('06:00'), at('13:00')),
      activityRow('a2', 'break', at('07:00'), at('07:20')),
      activityRow('a3', 'break', at('09:00'), at('09:45')),
      activityRow('a4', 'break', at('10:30'), at('10:40')),
      activityRow('a5', 'break', at('11:00'), at('11:05')),
    ], at('18:00'))
    const state = await f.state()

    expect(breakReminder(state.activities, state.settings, f.clock())).toMatchObject({ workedWithoutBreakMinutes: 180, shortBreakMinutes: 15, due: false })
    expect(daySummaries(state.activities, state.settings, state.services, f.clock())[0]).toMatchObject({ breaks: 80, shortBreaks: 35 })
  })

  it('une pause ouverte toute la nuit ne remet rien à zéro, et n’est pas courte', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', dayBefore('18:00'), null), activityRow('a2', 'break', dayBefore('21:00'), null)], at('08:00'))
    const state = await f.state()

    expect(breakReminder(state.activities, state.settings, f.clock())).toMatchObject({ workedWithoutBreakMinutes: 180, shortBreakMinutes: 0, due: false })
  })

  it('une fois close, une pause anormalement longue remet le compteur à zéro, comme au serveur', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', at('06:00'), at('14:00')), activityRow('a2', 'break', at('09:00'), at('13:00'))], at('18:00'))
    const state = await f.state()

    expect(breakReminder(state.activities, state.settings, f.clock())).toMatchObject({ workedWithoutBreakMinutes: 60, due: false })
  })
})
