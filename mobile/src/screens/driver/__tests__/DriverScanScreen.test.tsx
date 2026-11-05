import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb, restitutionRow } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'
import { tourLine } from '@/testing/toursDb'

import { DriverScanScreen } from '../DriverScanScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))

async function fixture() {
  const driver = await driverDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands }, restitutions: driver.restitutions, referentials: await new EntityCache(driver.db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  await render(<AppProvider services={fake.services}><DriverScanScreen /></AppProvider>)
  return { ...fake, ...driver }
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('le scanner du chauffeur', () => {
  beforeEach(() => mockPush.mockClear())

  it('attend un code, caméra à portée', async () => {
    await fixture()

    expect(screen.getByText('Douchette, caméra ou saisie : le colis lu vous mène au bon écran.')).toBeOnTheScreen()
    expect(screen.getByTestId('scan-camera')).toBeOnTheScreen()
    expect(screen.queryByTestId('scan-go')).toBeNull()
  })

  it('un colis prêt mène au chargement de sa tournée, sans rien écrire', async () => {
    const f = await fixture()
    await scan('b-1')

    expect(await screen.findByText('À charger')).toBeOnTheScreen()
    await fireEvent.press(await screen.findByTestId('scan-go'))
    expect(mockPush).toHaveBeenCalledWith('/driver/tours/T1')
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('un colis chargé d’une tournée partie mène à son arrêt', async () => {
    await fixture()
    await scan('R-1')

    expect(await screen.findByText('À livrer')).toBeOnTheScreen()
    await fireEvent.press(await screen.findByTestId('scan-go'))
    expect(mockPush).toHaveBeenCalledWith('/driver/stop/S-T2?tour=T2')
  })

  it('un colis refusé mène au camion', async () => {
    await fixture()
    await scan('R-2')

    expect(await screen.findByText('À décharger')).toBeOnTheScreen()
    await fireEvent.press(await screen.findByTestId('scan-go'))
    expect(mockPush).toHaveBeenCalledWith('/driver/truck/T2')
  })

  it('un colis livré ne mène nulle part ; un code inconnu non plus, et les tournées restent à portée', async () => {
    await fixture()
    await scan('R-4')
    expect(await screen.findByText('Plus rien à faire')).toBeOnTheScreen()
    expect(screen.queryByTestId('scan-go')).toBeNull()

    await scan('ZZZ')
    expect(await screen.findByText('Colis introuvable')).toBeOnTheScreen()
    expect(screen.queryByTestId('scan-go')).toBeNull()
    await fireEvent.press(screen.getByTestId('scan-open-tours'))
    expect(mockPush).toHaveBeenCalledWith('/driver/tours')
  })

  it('un colis resté chez le chauffeur précédent : dit, sans geste', async () => {
    const f = await fixture()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourPackages: [tourLine('OSP8', 'T1', 'S-8', { preparation: 'loaded', custody: 'stranded' })] }, 'driver'))
    await scan('S-8')

    expect(await screen.findByText('Resté chez le chauffeur précédent')).toBeOnTheScreen()
    expect(screen.queryByTestId('scan-go')).toBeNull()
  })

  it('un colis à restituer mène à la restitution', async () => {
    const f = await fixture()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { truckRestitutions: [restitutionRow('SP1', 'X-1')] }, 'driver'))
    await scan('X-1')

    expect(await screen.findByText('À restituer')).toBeOnTheScreen()
    await fireEvent.press(await screen.findByTestId('scan-go'))
    expect(mockPush).toHaveBeenCalledWith('/driver/restitution')
  })

  it('une lecture impossible se dit', async () => {
    const f = await fixture()
    jest.spyOn(f.repository, 'list').mockRejectedValue(new Error('base occupée'))
    await scan('B-1')

    expect(await screen.findByText('Lecture impossible sur l’appareil : réessayez.')).toBeOnTheScreen()
  })
})
