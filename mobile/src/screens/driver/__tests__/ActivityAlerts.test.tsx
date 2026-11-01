import { fireEvent, render, screen } from '@testing-library/react-native'

import { AppProvider } from '@/runtime/AppProvider'
import { activitiesDb, NOW, today as at, yesterday as dayBefore } from '@/testing/activitiesFixture'
import { activityRow } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { ActivityCard } from '../ActivityCard'
import { DayScreen } from '../DayScreen'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }))

async function fixture(rows: Parameters<typeof activitiesDb>[0], start = NOW) {
  const driver = await activitiesDb(rows, start)
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    activities: driver.activities,
    referentials: await driver.cache.referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

type Fixture = Awaited<ReturnType<typeof fixture>>
const card = (f: Fixture) => render(<AppProvider services={f.services}><ActivityCard clock={f.clock} /></AppProvider>)
const day = (f: Fixture) => render(<AppProvider services={f.services}><DayScreen clock={f.clock} /></AppProvider>)
const alertOf = (id: string) => `activity-alert-00000000-0000-4000-8000-${id.padStart(12, '0')}`

describe('alerte de pause anormale', () => {
  it('à l’accueil : une pause ouverte depuis hier, sans rien bloquer', async () => {
    const f = await fixture([activityRow('a1', 'break', dayBefore('23:00'), null)], at('08:00'))
    await card(f)

    expect(await screen.findByTestId(alertOf('a1'))).toHaveTextContent('Pause ouverte depuis hier : terminez-la, un responsable pourra corriger l’heure.')
    expect(screen.getByTestId('activity-end-break')).toBeEnabled()

    await fireEvent.press(screen.getByTestId('activity-end-break'))

    expect(await screen.findByTestId('activity-off-duty')).toBeOnTheScreen()
    expect(screen.queryByTestId(alertOf('a1'))).toBeNull()
  })

  it('à l’accueil : ouverte depuis plus longtemps, la date plutôt que « hier » ; l’attente aussi', async () => {
    const f = await fixture([activityRow('a1', 'waiting', '2026-11-01T09:00:00.000Z', null)], at('08:00'))
    await card(f)

    expect(await screen.findByTestId(alertOf('a1'))).toHaveTextContent(/^Attente ouverte depuis le \d{2}\/\d{2}\/\d{4} : terminez-la/)
  })

  it('à l’accueil : une pause longue encore en cours', async () => {
    const f = await fixture([activityRow('a1', 'break', at('09:00'), null)])
    await card(f)

    expect(await screen.findByTestId(alertOf('a1'))).toHaveTextContent('Pause en cours depuis 3 h : terminez-la si elle est finie, un responsable pourra corriger l’heure.')
  })

  it('rien pour une pause normale, ni pour une pause relue au back-office', async () => {
    const f = await fixture([
      activityRow('a1', 'break', at('11:30'), null),
      activityRow('a2', 'break', dayBefore('09:00'), dayBefore('13:00'), { corrected: true, source: 'backoffice', timeSource: 'backoffice' }),
    ])
    await card(f)

    await screen.findByText(/^Pause en cours depuis/)
    expect(screen.queryByTestId(alertOf('a1'))).toBeNull()
    await screen.unmount()

    await day(f)
    await screen.findByTestId('day-yesterday')
    expect(screen.queryByTestId(alertOf('a2'))).toBeNull()
  })

  it('sur la journée : la pause close trop longue, et la pause ouverte depuis hier', async () => {
    const f = await fixture([
      activityRow('a1', 'break', at('08:00'), at('11:00')),
      activityRow('a2', 'break', dayBefore('16:00'), null),
    ])
    await day(f)

    expect(await screen.findByTestId(alertOf('a1'))).toHaveTextContent('Pause de 3 h, anormalement longue : un responsable pourra corriger l’heure.')
    expect(screen.getByTestId(alertOf('a2'))).toHaveTextContent('Pause ouverte depuis hier : terminez-la, un responsable pourra corriger l’heure.')
  })

  it('sur la journée : les pauses courtes sont comptées à part', async () => {
    const f = await fixture([
      activityRow('a1', 'work', at('06:00'), at('11:00')),
      activityRow('a2', 'break', at('07:00'), at('07:20')),
    ])
    await day(f)

    expect(await screen.findByText('dont pauses courtes : 20 min')).toBeOnTheScreen()
  })
})
