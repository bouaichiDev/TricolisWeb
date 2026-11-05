import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { closedStop, completionDb } from '@/testing/completionDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { TourStopsScreen } from '../TourStopsScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

async function fixture(options: Parameters<typeof fakeServices>[0] = {}) {
  const driver = await completionDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery, returns: driver.returns,
    referentials: await new EntityCache(driver.db).referential(), ...options,
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

const show = (f: Awaited<ReturnType<typeof fixture>>) => render(<AppProvider services={f.services}><TourStopsScreen tourId="T2" /></AppProvider>)
const openStop = (f: Awaited<ReturnType<typeof fixture>>) => f.cache.put(undefined, 'tour_stop', closedStop({ status: 'arrived', can: { arrive: false, complete: true, skip: true } }), 'driver', 'T2')

describe('la synthèse de la clôture', () => {
  beforeEach(() => mockPush.mockClear())

  it('donne les arrêts, les prestations, ce qui reste dans le camion', async () => {
    const f = await fixture()
    await show(f)
    await fireEvent.press(await screen.findByTestId('complete-open'))

    expect(within(screen.getByTestId('closure-stops-done')).getByText('1')).toBeOnTheScreen()
    expect(within(screen.getByTestId('closure-stops-open')).getByText('0')).toBeOnTheScreen()
    expect(within(screen.getByTestId('closure-services-done')).getByText('1')).toBeOnTheScreen()
    expect(within(screen.getByTestId('closure-on-truck')).getByText('3')).toBeOnTheScreen()
  })

  it('chaque anomalie mène à l’écran qui la règle', async () => {
    const f = await fixture()
    await show(f)
    await fireEvent.press(await screen.findByTestId('complete-open'))

    await fireEvent.press(screen.getByTestId('complete-anomaly-on_truck'))

    expect(mockPush).toHaveBeenCalledWith('/driver/truck/T2')
    expect(screen.queryByTestId('complete-confirm')).toBeNull()
  })

  it('un arrêt qui bloque explique, s’ouvre, et le bouton reste inactif', async () => {
    const f = await fixture()
    await openStop(f)
    await show(f)
    await fireEvent.press(await screen.findByTestId('complete-open'))

    expect(screen.getByTestId('complete-blocking-open_stops')).toBeOnTheScreen()
    expect(screen.getByTestId('complete-confirm')).toBeDisabled()
    await fireEvent.press(screen.getByTestId('complete-stop-1'))
    expect(mockPush).toHaveBeenCalledWith('/driver/stop/S-T2?tour=T2')
  })

  it('dit l’état de la synchronisation, et ce qu’il reste à traiter', async () => {
    const f = await fixture({ counts: { conflict: 2 } })
    await f.runner.refresh()
    await show(f)
    await fireEvent.press(await screen.findByTestId('complete-open'))

    expect(within(screen.getByTestId('complete-sync')).getByText('2 opérations à traiter')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('complete-sync'))
    expect(mockPush).toHaveBeenCalledWith('/issues')
  })
})

describe('la liste des arrêts', () => {
  beforeEach(() => mockPush.mockClear())

  it('donne la progression, met le prochain arrêt en avant et mène à lui ; terminer la tournée attend', async () => {
    const f = await fixture()
    await openStop(f)
    await show(f)

    expect(await screen.findByTestId('stops-progress')).toBeOnTheScreen()
    expect(within(screen.getByTestId('stop-1')).getByText('Prochain arrêt')).toBeOnTheScreen()
    expect(within(screen.getByTestId('stop-1')).getByText('Code 1234')).toBeOnTheScreen()
    expect(screen.getByTestId('stops-next')).toHaveTextContent('Continuer : arrêt 1')
    await fireEvent.press(screen.getByTestId('stops-next'))
    expect(mockPush).toHaveBeenCalledWith('/driver/stop/S-T2?tour=T2')
  })

  it('tous les arrêts fermés : plus de suivant', async () => {
    const f = await fixture()
    await show(f)

    await screen.findByTestId('stop-1')
    expect(screen.queryByTestId('stops-next')).toBeNull()
    expect(screen.getByTestId('complete-open')).toBeOnTheScreen()
    expect(within(screen.getByTestId('stop-1')).queryByText('Prochain arrêt')).toBeNull()
  })
})
