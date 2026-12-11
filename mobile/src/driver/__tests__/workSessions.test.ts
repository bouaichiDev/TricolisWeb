import { activitiesDb, today as next, yesterday as first } from '@/testing/activitiesFixture'
import { activityRow, driverStop } from '@/testing/driverDb'

import { breakReminder } from '../activities/breakReminder'
import { daySummaries } from '../activities/summary'
import { localDay } from '../activities/time'

type Rows = Parameters<typeof activitiesDb>[0]

/** D : la veille du jour de référence, D+1 : le jour de référence ; heures locales. */
async function days(rows: Rows, now: string) {
  const f = await activitiesDb(rows, now)
  const state = await f.state()
  const at = new Date(now)
  const [plus, day] = daySummaries(state.activities, state.settings, state.services, at)
  const reminder = (date = localDay(at)) => breakReminder(state.activities, state.settings, at, date)
  return { f, state, at, day, plus, reminder }
}

describe('services de nuit (miroir de WorkSessions, BreakRule, DriverDay)', () => {
  it('V1 : la pause d’après minuit compte le jour du service', async () => {
    const { day, plus, reminder } = await days([
      activityRow('w1', 'work', first('22:00'), next('06:00')), activityRow('b1', 'break', next('01:00'), next('01:45')),
    ], next('12:00'))

    expect(day).toMatchObject({ work: 480, breaks: 45, waiting: 0, drivingAndOther: 435 })
    expect(day.activities).toHaveLength(2)
    expect(reminder(day.day)).toMatchObject({ workedWithoutBreakMinutes: 255, due: true })
    expect(plus).toMatchObject({ work: 0, breaks: 0, waiting: 0, drivingAndOther: 0, activities: [] })
    expect(reminder(plus.day)).toMatchObject({ workedWithoutBreakMinutes: 0, due: false })
  })

  it('V2 : ce qui commence après la fin du service compte son propre jour', async () => {
    const { day, plus, reminder } = await days([
      activityRow('w1', 'work', first('22:00'), next('02:00')), activityRow('a1', 'waiting', next('03:00'), next('03:30')),
    ], next('12:00'))

    expect(day).toMatchObject({ work: 240, waiting: 0, drivingAndOther: 240 })
    expect(plus).toMatchObject({ work: 0, waiting: 30, drivingAndOther: 0 })
    expect(reminder(plus.day)).toMatchObject({ workedWithoutBreakMinutes: 0, due: false })
  })

  it('V3 : deux services le même jour, le rappel porte sur le dernier', async () => {
    const { plus, reminder, state, at } = await days([
      activityRow('w1', 'work', next('06:00'), next('11:00')), activityRow('w2', 'work', next('14:00'), null), activityRow('b1', 'break', next('14:30'), next('14:40')),
    ], next('15:00'))

    expect(plus).toMatchObject({ work: 360, breaks: 10, drivingAndOther: 350 })
    expect(plus.activities.filter((view) => view.end === null)).toHaveLength(1)
    expect(reminder()).toMatchObject({ workedWithoutBreakMinutes: 50, due: false })
    // Sans jour demandé, le rappel de l'accueil dit la même chose.
    expect(breakReminder(state.activities, state.settings, at)).toMatchObject({ workedWithoutBreakMinutes: 50, due: false })
  })

  it('le début d’un service en fait partie, sa fin non', async () => {
    const { day, plus } = await days([
      activityRow('w1', 'work', first('22:00'), next('02:00')),
      activityRow('b1', 'break', first('22:00'), first('22:10')),
      activityRow('a1', 'waiting', next('02:00'), next('02:20')),
    ], next('12:00'))

    expect(day).toMatchObject({ breaks: 10, waiting: 0 })
    expect(plus).toMatchObject({ waiting: 20, work: 0 })
  })

  it('un service ouvert court jusqu’à maintenant et contient ce qui commence après lui', async () => {
    const { day, plus, state, at } = await days([
      activityRow('w1', 'work', first('23:00'), null), activityRow('b1', 'break', next('00:30'), next('00:40')),
    ], next('05:00'))

    expect(day).toMatchObject({ work: 360, breaks: 10, drivingAndOther: 350, provisional: true })
    expect(plus.activities).toEqual([])
    // Le rappel de l'accueil suit le service en cours, pas le calendrier.
    expect(breakReminder(state.activities, state.settings, at)).toMatchObject({ workedWithoutBreakMinutes: 350, due: true })
  })

  it('une prestation commencée pendant le service compte le jour de ce service', async () => {
    const f = await activitiesDb([activityRow('w1', 'work', first('22:00'), next('06:00'))], next('12:00'))
    const execution = { startedAt: next('01:00'), durationMinutes: 30 }
    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourStops: [driverStop({ services: [{ id: 'SV1', execution }] })] }, 'driver'))
    const state = await f.state()

    const [plus, day] = daySummaries(state.activities, state.settings, state.services, f.clock())

    expect(day).toMatchObject({ service: 30, drivingAndOther: 450 })
    expect(plus.service).toBe(0)
  })

  it('après la fin d’un service de nuit, le rappel du jour se tait', async () => {
    const { state, at } = await days([activityRow('w1', 'work', first('22:00'), next('06:00'))], next('07:00'))

    expect(breakReminder(state.activities, state.settings, at)).toMatchObject({ workedWithoutBreakMinutes: 0, due: false })
  })
})
