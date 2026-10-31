import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { StopScreen } from '../StopScreen'
import { TourStopsScreen } from '../TourStopsScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(async () => 'file:///tmp/signature.png') }))
jest.mock('react-native-svg', () => ({ __esModule: true, default: () => null, Path: () => null }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn(async () => ({ path: 'file:///docs/sig.png', sha256: 'a'.repeat(64) })) }))

async function fixture() {
  const driver = await driverDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery,
    referentials: await new EntityCache(driver.db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

describe('tournée du chauffeur : arrêts, livraison, preuve', () => {
  beforeEach(() => mockPush.mockClear())

  it('liste les arrêts dans l’ordre et ouvre celui qu’on choisit', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><TourStopsScreen tourId="T1" /></AppProvider>)

    await fireEvent.press(await screen.findByText('Arrêt 1 · Mme Dupont'))

    expect(mockPush).toHaveBeenCalledWith('/driver/stop/S-T1?tour=T1')
  })

  it('arrive, livre un colis, chronomètre une prestation, sans rien confirmer avant l’envoi', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><StopScreen tourId="T1" stopId="S-T1" /></AppProvider>)

    await fireEvent.press(await screen.findByTestId('stop-arrive'))
    expect(await screen.findByText('Arrivée en attente d’envoi')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('deliver-B-3'))
    expect(await screen.findByTestId('line-pending-B-3')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('start-SV2'))
    expect(await screen.findByText(/Démarrée à/)).toBeOnTheScreen()
    expect(screen.getByTestId('outcome-SV1-failed')).toBeOnTheScreen()
    expect(await f.outbox.counts()).toMatchObject({ pending: 3 })
  })

  it('enregistre une preuve sans signature avec un motif, hors ligne', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><StopScreen tourId="T1" stopId="S-T1" /></AppProvider>)
    await fireEvent.press(await screen.findByTestId('stop-arrive'))

    await fireEvent.press(await screen.findByTestId('proof-SV1'))
    await fireEvent.changeText(screen.getByTestId('proof-recipient'), 'Anne Dupont')
    await fireEvent.press(screen.getByTestId('proof-save'))
    expect(screen.getByTestId('proof-error')).toHaveTextContent('Faites signer, ou choisissez « Pas de signature » avec un motif.')

    await fireEvent.press(screen.getByTestId('proof-no-signature'))
    await fireEvent.changeText(screen.getByTestId('proof-no-signature-reason'), 'Destinataire ne peut pas signer')
    await fireEvent.press(screen.getByTestId('proof-save'))

    expect(await screen.findByText('Preuve en attente d’envoi')).toBeOnTheScreen()
  })
})
