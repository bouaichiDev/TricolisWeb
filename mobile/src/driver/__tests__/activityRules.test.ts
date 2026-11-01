import { activitiesDb, NOW, today as at, yesterday as dayBefore } from '@/testing/activitiesFixture'
import { activityRow, driverActivityRows, driverStop } from '@/testing/driverDb'

import { breakReminder } from '../activities/breakReminder'
import { daySummaries } from '../activities/summary'
import { formatMinutes, localDay, minutesOf } from '../activities/time'

const remind = async (f: Awaited<ReturnType<typeof activitiesDb>>, now = NOW) => {
  const state = await f.state()
  return breakReminder(state.activities, state.settings, new Date(now))
}

describe('rappel de pause (miroir de BreakRule)', () => {
  it('est dû après `afterMinutes` de travail, pas avant', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', at('08:00'), null)])

    expect(await remind(f, at('11:59'))).toMatchObject({ due: false, workedWithoutBreakMinutes: 239, afterMinutes: 240, durationMinutes: 45 })
    expect(await remind(f, at('12:00'))).toMatchObject({ due: true, workedWithoutBreakMinutes: 240, provisional: false })
  })

  it('n’est pas dû sans service, ni pendant une pause', async () => {
    expect(await remind(await activitiesDb())).toMatchObject({ due: false, workedWithoutBreakMinutes: 0 })

    const f = await activitiesDb([activityRow('a1', 'work', at('07:00'), null), activityRow('a2', 'break', at('11:30'), null)])
    expect(await remind(f)).toMatchObject({ due: false })
  })

  it('repart à la fin de la dernière pause assez longue', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', at('06:00'), null), activityRow('a2', 'break', at('08:00'), at('08:45'))])

    expect(await remind(f)).toMatchObject({ due: false, workedWithoutBreakMinutes: 195 })
    expect(await remind(f, at('12:45'))).toMatchObject({ due: true, workedWithoutBreakMinutes: 240 })
  })

  it('une pause trop courte se déduit sans remettre à zéro ; l’attente reste du travail', async () => {
    const f = await activitiesDb([
      activityRow('a1', 'work', at('07:30'), null), activityRow('a2', 'break', at('08:00'), at('08:30')), activityRow('a3', 'waiting', at('09:00'), at('10:00')),
    ])

    expect(await remind(f)).toMatchObject({ due: true, workedWithoutBreakMinutes: 240 })
  })

  it('un changement de règle à la synchronisation change le rappel', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', at('10:00'), null)])
    expect(await remind(f)).toMatchObject({ due: false })

    await f.settings({ breaks: { afterMinutes: 120, durationMinutes: 20 } })

    expect(await remind(f)).toMatchObject({ due: true, afterMinutes: 120, durationMinutes: 20 })
  })

  it('une pause oubliée la veille reste ouverte mais ne fait pas taire le rappel du jour', async () => {
    const f = await activitiesDb([...driverActivityRows, activityRow('b1', 'work', at('07:00'), null)])

    expect(await remind(f)).toMatchObject({ due: true, workedWithoutBreakMinutes: 300 })
    expect((await f.state()).open.map((view) => view.type)).toEqual(['break', 'work'])
  })

  it('un service de nuit garde sa journée : la pause d’avant minuit compte', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', dayBefore('21:00'), null), activityRow('a2', 'break', dayBefore('22:00'), dayBefore('22:45'))], at('02:00'))

    expect(await remind(f, at('02:00'))).toMatchObject({ due: false, workedWithoutBreakMinutes: 195 })
    expect(await remind(f, at('02:45'))).toMatchObject({ due: true, workedWithoutBreakMinutes: 240 })
  })

  it('signale un compteur fait d’heures non confirmées ; aucun rappel sans règle servie', async () => {
    const f = await activitiesDb([], at('08:00'))
    await f.activities.commands.start(await f.state(), 'work')
    expect(await remind(f, at('12:00'))).toMatchObject({ due: true, provisional: true })

    await f.settings({ breaks: null })
    expect(await remind(f, at('12:00'))).toBeNull()
  })

  it('suit les codes des réglages quand ils sont renommés', async () => {
    const f = await activitiesDb([activityRow('a1', 'shift', at('07:00'), null)])
    await f.settings({ activities: [{ code: 'shift', label: 'Tournée', exclusive: false, role: 'work' }, { code: 'rest', label: 'Repos', exclusive: true, role: 'break' }] })

    expect(await remind(f)).toMatchObject({ due: true, workedWithoutBreakMinutes: 300 })
  })
})

describe('horloge de l’appareil erronée', () => {
  it('une fin avant le début donne une durée provisoire nulle, jamais négative', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', at('10:00'), null)])
    f.at(at('08:00'))
    await f.activities.commands.end((await f.state()).open[0])
    f.at(NOW)

    const state = await f.state()
    expect(state.activities[0]).toMatchObject({ end: at('08:00'), provisional: true, officialMinutes: null })
    expect(minutesOf(state.activities[0], f.clock())).toBe(0)
    expect(daySummaries(state.activities, state.settings, state.services, f.clock())[0]).toMatchObject({ work: 0, drivingAndOther: 0, provisional: true })
    expect(await remind(f)).toMatchObject({ due: false, workedWithoutBreakMinutes: 0 })
  })
})

describe('résumé des jours', () => {
  it('sépare aujourd’hui et hier, durées officielles et correction', async () => {
    const f = await activitiesDb([
      activityRow('a1', 'work', dayBefore('07:00'), dayBefore('15:00')),
      activityRow('a2', 'break', dayBefore('10:00'), dayBefore('10:45'), { corrected: true, correctionReason: 'Bureau', durationMinutes: 40 }),
      activityRow('a3', 'waiting', dayBefore('12:00'), dayBefore('12:20')),
    ])
    const state = await f.state()

    const [today, yesterday] = daySummaries(state.activities, state.settings, state.services, f.clock())

    expect(today).toMatchObject({ day: localDay(f.clock()), work: 0, provisional: false, activities: [] })
    // La durée officielle corrigée l'emporte sur l'écart des heures.
    expect(yesterday).toMatchObject({ work: 480, breaks: 40, waiting: 20, service: 0, drivingAndOther: 420, provisional: false })
    expect(yesterday.activities).toHaveLength(3)
  })

  it('une activité compte tout entière le jour où elle commence, comme au serveur', async () => {
    const f = await activitiesDb([...driverActivityRows.slice(0, 1), activityRow('c1', 'work', dayBefore('20:00'), at('06:00'))])
    const state = await f.state()

    const [today, yesterday] = daySummaries(state.activities, state.settings, state.services, f.clock())

    expect(today.activities).toEqual([])
    expect(yesterday.work).toBe(480 + 600)
  })

  it('une pause sans fin de la veille rend ce jour-là provisoire', async () => {
    const f = await activitiesDb(driverActivityRows)
    const state = await f.state()

    const [, yesterday] = daySummaries(state.activities, state.settings, state.services, f.clock())

    expect(yesterday.provisional).toBe(true)
    expect(yesterday.activities.find((view) => view.end === null)).toMatchObject({ type: 'break', provisional: false })
  })

  it('déduit la conduite : service − exclusives − prestations, sans descendre sous zéro', async () => {
    const f = await activitiesDb([activityRow('a1', 'work', at('06:00'), at('10:00')), activityRow('a2', 'break', at('07:00'), at('07:45'))])
    const execution = { startedAt: at('08:00'), endedAt: at('08:30'), durationMinutes: 30 }
    await f.db.transaction((tx) => f.cache.applyRows(tx, {
      tourStops: [driverStop({ services: [{ id: 'SV1', execution }, { id: 'SV2', execution: null }, { id: 'SV3', execution: { ...execution, durationMinutes: null } }] })],
    }, 'driver'))
    const state = await f.state()

    const [today] = daySummaries(state.activities, state.settings, state.services, f.clock())

    expect(today).toMatchObject({ work: 240, breaks: 45, service: 30, drivingAndOther: 165, provisional: false })
  })

  it('une durée de l’appareil est provisoire, pas officielle', async () => {
    const f = await activitiesDb([], at('08:00'))
    await f.activities.commands.start(await f.state(), 'work')
    f.at(at('08:30'))
    await f.activities.commands.end((await f.state()).open[0])
    const state = await f.state()

    const [today] = daySummaries(state.activities, state.settings, state.services, f.clock())

    expect(today).toMatchObject({ work: 30, provisional: true })
    expect(today.activities[0]).toMatchObject({ provisional: true, officialMinutes: null })
  })

  it('formate les durées', () => {
    expect([formatMinutes(45), formatMinutes(240), formatMinutes(245), formatMinutes(-3)]).toEqual(['45 min', '4 h', '4 h 05', '0 min'])
  })
})
