import { act, fireEvent, render, screen } from '@testing-library/react-native'

import { AppProvider } from '@/runtime/AppProvider'
import { activitiesDb, NOW, today as at } from '@/testing/activitiesFixture'
import { activityRow, driverActivityRows } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'
import { HomeScreen } from '@/screens/HomeScreen'

import { ActivityCard } from '../ActivityCard'
import { DayScreen } from '../DayScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn() }) }))

async function fixture(rows: Parameters<typeof activitiesDb>[0] = [], start = NOW) {
  const driver = await activitiesDb(rows, start)
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    activities: driver.activities,
    referentials: await driver.cache.referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

const card = (f: Awaited<ReturnType<typeof fixture>>) => render(<AppProvider services={f.services}><ActivityCard clock={f.clock} /></AppProvider>)
const day = (f: Awaited<ReturnType<typeof fixture>>) => render(<AppProvider services={f.services}><DayScreen clock={f.clock} /></AppProvider>)

describe('temps de travail à l’accueil du chauffeur', () => {
  beforeEach(() => mockPush.mockClear())

  it('prend le service : tout de suite en cours, provisoire, en attente d’envoi', async () => {
    const f = await fixture()
    await card(f)
    expect(await screen.findByTestId('activity-off-duty')).toHaveTextContent('Hors service')

    await fireEvent.press(screen.getByTestId('activity-start-work'))

    expect(await screen.findByText('Service en cours depuis 0 min')).toBeOnTheScreen()
    expect(screen.getByText('provisoire — en attente d’envoi')).toBeOnTheScreen()
    expect(screen.getByTestId('activity-end-work')).toHaveTextContent('Fin de service')
    expect((await f.outbox.nextBatch(5))[0]).toMatchObject({ type: 'driver.activity.start', target: { type: 'driver_activity' }, payload: { type: 'work' } })
  })

  it('commence une pause puis reprend ; l’attente est indisponible pendant la pause', async () => {
    const f = await fixture([activityRow('a1', 'work', at('08:00'), null)])
    await card(f)

    await fireEvent.press(await screen.findByTestId('activity-start-break'))
    expect(await screen.findByText('Pause en cours depuis 0 min')).toBeOnTheScreen()
    expect(screen.getByTestId('activity-start-waiting')).toBeDisabled()

    await fireEvent.press(screen.getByTestId('activity-end-break'))
    expect(await screen.findByTestId('activity-start-break')).toBeEnabled()
    expect(screen.queryByText('Pause en cours depuis 0 min')).toBeNull()
    expect((await f.outbox.nextBatch(5)).map((operation) => operation.type)).toEqual(['driver.activity.start', 'driver.activity.end'])
  })

  it('termine une attente, avec un libellé servi', async () => {
    const f = await fixture([activityRow('a1', 'work', at('08:00'), null), activityRow('a2', 'waiting', at('11:30'), null)])
    await card(f)

    expect(await screen.findByText('Attente en cours depuis 30 min')).toBeOnTheScreen()
    expect(screen.getByTestId('activity-end-waiting')).toHaveTextContent('Fin d’attente')
    expect(screen.getByLabelText('Terminer : Attente')).toBeOnTheScreen()
  })

  it('rappelle la pause passé le seuil, sans rien bloquer', async () => {
    const f = await fixture([activityRow('a1', 'work', at('08:00'), null)], at('11:00'))
    await card(f)
    await screen.findByTestId('activity-start-break')
    expect(screen.queryByTestId('break-reminder')).toBeNull()
    await screen.unmount()

    f.at(NOW)
    await card(f)

    expect(await screen.findByTestId('break-reminder')).toHaveTextContent('Pause recommandée : 45 min après 4 h de travail (règle de l’entreprise)')
    expect(screen.getByTestId('activity-end-work')).toBeEnabled()
    expect(screen.getByTestId('activity-start-break')).toBeEnabled()
    expect(screen.getByTestId('activity-start-waiting')).toBeEnabled()
  })

  it('reprend les valeurs du rappel dans les réglages', async () => {
    const f = await fixture([activityRow('a1', 'work', at('10:00'), null)])
    await f.settings({ breaks: { afterMinutes: 120, durationMinutes: 20 } })
    await card(f)

    expect(await screen.findByTestId('break-reminder')).toHaveTextContent('Pause recommandée : 20 min après 2 h de travail (règle de l’entreprise)')
  })

  it('montre ouverte la pause sans fin de la veille et permet de la terminer', async () => {
    const f = await fixture(driverActivityRows)
    await card(f)

    expect(await screen.findByText(/^Pause en cours depuis/)).toBeOnTheScreen()
    expect(screen.getByText(/^Commencée le .* à /)).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('activity-end-break'))
    expect(await screen.findByTestId('activity-off-duty')).toBeOnTheScreen()
  })

  it('montre le refus du serveur', async () => {
    const f = await fixture()
    const id = await f.activities.commands.start(await f.state(), 'work')
    await f.outbox.record([{ operationId: id, result: 'rejected', code: 'invalid', message: 'Chevauchement.' }])
    await card(f)

    expect(await screen.findByTestId('activity-refused')).toHaveTextContent('Déclaration refusée par le serveur : Chevauchement.')
    expect(screen.getByTestId('activity-off-duty')).toBeOnTheScreen()
  })

  it('signale des activités pas paramétrées et une lecture impossible', async () => {
    const f = await fixture()
    await f.settings({ activities: [] })
    await card(f)
    expect(await screen.findByTestId('activities-not-configured')).toBeOnTheScreen()
    expect(screen.queryByTestId('activity-start-work')).toBeNull()
    await screen.unmount()

    jest.spyOn(f.activities.repository, 'state').mockRejectedValue(new Error('base occupée'))
    await card(f)
    expect(await screen.findByTestId('activities-error')).toBeOnTheScreen()
  })

  it('un double appui n’écrit qu’une déclaration', async () => {
    const f = await fixture()
    await card(f)
    const button = await screen.findByTestId('activity-start-work')

    await act(async () => {
      fireEvent.press(button)
      fireEvent.press(button)
    })

    await screen.findByTestId('activity-end-work')
    expect(await f.outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('ouvre la journée ; la carte s’affiche à l’accueil de l’espace chauffeur', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><HomeScreen space="driver"><ActivityCard clock={f.clock} /></HomeScreen></AppProvider>)

    await fireEvent.press(await screen.findByTestId('open-day'))

    expect(mockPush).toHaveBeenCalledWith('/driver/day')
    expect(screen.getByTestId('activity-card')).toBeOnTheScreen()
  })
})

describe('résumé de la journée', () => {
  it('distingue le provisoire d’aujourd’hui de l’officiel et du corrigé d’hier', async () => {
    const f = await fixture(driverActivityRows.slice(0, 2), at('08:00'))
    await f.activities.commands.start(await f.state(), 'work')
    f.at(at('08:30'))
    await day(f)

    expect(await screen.findByTestId('day-today-state')).toHaveTextContent('Provisoire : des durées viennent de l’appareil (en attente d’envoi) ou courent encore. Rien n’est officiel.')
    expect(screen.getByText('30 min · provisoire — en attente d’envoi')).toBeOnTheScreen()
    expect(screen.getByTestId('day-yesterday-state')).toHaveTextContent('Durées officielles du serveur.')
    expect(screen.getByText('8 h · officiel')).toBeOnTheScreen()
    expect(screen.getByText('45 min · officiel')).toBeOnTheScreen()
    expect(screen.getByText('Corrigé par le back-office : Pause saisie par le bureau')).toBeOnTheScreen()
    expect(screen.getByText('Conduite et autres (déduit) : 7 h 15')).toBeOnTheScreen()
  })

  it('n’affiche pas comme officielle une activité servie qui court encore', async () => {
    const f = await fixture([activityRow('a1', 'work', at('10:00'), null)])
    await day(f)

    expect(await screen.findByText('2 h · en cours, pas encore officiel')).toBeOnTheScreen()
    expect(screen.getByTestId('day-today-state')).toHaveTextContent(/^Provisoire/)
  })

  it('dit qu’une heure de l’appareil a été corrigée de l’écart de son horloge', async () => {
    const f = await fixture([activityRow('a1', 'work', at('07:00'), at('11:00'), { timeSource: 'device_corrected', clockOffsetSeconds: 900 })])
    await day(f)

    expect(await screen.findByText('Heure de l’appareil corrigée')).toBeOnTheScreen()
    expect(screen.getByText('4 h · officiel')).toBeOnTheScreen()
  })

  it('montre les jours vides et une lecture impossible', async () => {
    const f = await fixture()
    await day(f)
    expect(await screen.findAllByText('Aucune activité déclarée ce jour.')).toHaveLength(2)
    await screen.unmount()

    jest.spyOn(f.activities.repository, 'state').mockRejectedValue(new Error('base occupée'))
    await day(f)
    expect(await screen.findByTestId('day-error')).toBeOnTheScreen()
  })
})
