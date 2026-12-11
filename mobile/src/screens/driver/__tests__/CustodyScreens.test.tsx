import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'
import { tourLine } from '@/testing/toursDb'

import { LoadingScreen } from '../LoadingScreen'
import { StopScreen } from '../StopScreen'
import { TruckScreen } from '../TruckScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

const STRANDED = { preparation: 'loaded', custody: 'stranded' }
const TRANSFER = { preparation: 'loaded', custody: 'transfer' }

async function fixture(tourId: string) {
  const driver = await driverDb(openNodeDb())
  await driver.db.transaction((tx) => driver.cache.applyRows(tx, { tourPackages: [tourLine('OSP8', tourId, 'S-8', STRANDED), tourLine('OSP9', tourId, 'S-9', TRANSFER)] }, 'driver'))
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery, returns: driver.returns,
    referentials: await new EntityCache(driver.db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

const loading = (f: Awaited<ReturnType<typeof fixture>>) => render(<AppProvider services={f.services}><LoadingScreen id="T1" /></AppProvider>)

describe('au chargement, une tournée qui a changé de chauffeur', () => {
  it('un colis resté chez le précédent : affiché, hors des comptes, jamais envoyé', async () => {
    const f = await fixture('T1')
    await loading(f)

    expect(await screen.findByText('2/4 chargés')).toBeOnTheScreen()
    expect(screen.getByTestId('stranded-S-8')).toHaveTextContent('Resté chez le chauffeur précédent')
    expect(screen.getByTestId('loading-stranded')).toHaveTextContent('1 colis resté chez le chauffeur précédent, hors des comptes')
    expect(within(screen.getByTestId('count-loaded')).getByText('2')).toBeOnTheScreen()

    await scan('S-8')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis S-8 est resté chez le chauffeur précédent : il ne se charge pas ici.')
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('un colis du même camion : le scan part même s’il est dit chargé, en attente d’envoi, une seule fois', async () => {
    const f = await fixture('T1')
    await loading(f)
    await screen.findByText('2/4 chargés')
    expect(screen.getByTestId('transfer-S-9')).toBeOnTheScreen()

    await scan('S-9')

    expect(await screen.findByText('Reprise enregistrée sur l’appareil')).toBeOnTheScreen()
    expect((await f.outbox.nextBatch(5))[0]).toMatchObject({ type: 'tour.package.load', payload: { servicePackageId: 'OSP9', status: 'loaded' } })
    expect(screen.queryByTestId('transfer-S-9')).toBeNull()

    await scan('S-9')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis S-9 est déjà chargé.')
    expect(await f.outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('la tournée partie, le scan reste ouvert pour reprendre un colis du même camion', async () => {
    const f = await fixture('T1')
    await f.db.run("UPDATE entities SET data = json_set(data, '$.actualStartAt', '2026-10-31T07:42:00Z', '$.status', 'in_progress') WHERE type = 'tour' AND id = 'T1'")
    await f.db.run("UPDATE entities SET data = json_set(data, '$.preparation', 'loaded') WHERE type = 'tour_package' AND id IN ('OSP1', 'OSP2')")
    await loading(f)

    expect(await screen.findByTestId('transfer-open')).toHaveTextContent(/^1 colis à reprendre/)
    await scan('S-9')
    expect(await screen.findByText('Reprise enregistrée sur l’appareil')).toBeOnTheScreen()
  })

  it('le départ ne réclame pas de motif pour un colis resté chez le précédent', async () => {
    const f = await fixture('T1')
    await f.db.run("UPDATE entities SET data = json_set(data, '$.preparation', 'loaded') WHERE type = 'tour_package' AND id IN ('OSP1', 'OSP2')")
    await loading(f)
    await screen.findByText('4/4 chargés')

    await fireEvent.press(screen.getByTestId('depart-open'))
    expect(screen.queryByTestId('depart-reason')).toBeNull()
  })
})

describe('à l’arrêt et au camion', () => {
  it('un colis resté chez le précédent ne se livre pas', async () => {
    const f = await fixture('T1')
    await f.db.run("UPDATE entities SET data = json_set(data, '$.can', json('{\"arrive\":false,\"complete\":true,\"skip\":false}')) WHERE type = 'tour_stop'")
    await render(<AppProvider services={f.services}><StopScreen tourId="T1" stopId="S-T1" /></AppProvider>)

    expect(await screen.findByTestId('stranded-S-8')).toBeOnTheScreen()
    expect(screen.queryByTestId('deliver-S-8')).toBeNull()
    expect(screen.getByTestId('deliver-S-9')).toBeOnTheScreen()
  })

  it('il est dans son groupe à part au camion, ne se décharge pas, et son scan le dit', async () => {
    const f = await fixture('T2')
    await render(<AppProvider services={f.services}><TruckScreen tourId="T2" /></AppProvider>)

    expect(await screen.findByTestId('group-stranded-S-8')).toBeOnTheScreen()
    expect(screen.queryByTestId('unload-S-8')).toBeNull()
    expect(screen.getByTestId('unload-S-9')).toBeOnTheScreen()

    await scan('S-8')
    expect(screen.getByTestId('truck-notice')).toHaveTextContent('Le colis S-8 est resté chez le chauffeur précédent : il n’est pas dans ce camion.')
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })
})
