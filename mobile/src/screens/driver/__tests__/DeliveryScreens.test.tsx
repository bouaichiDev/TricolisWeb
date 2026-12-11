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

    await fireEvent.press(await screen.findByText('Arrêt 1 : Mme Dupont'))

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
    expect(await screen.findByText(/Commencée à/)).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('outcome-open-SV1'))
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

  it('termine une prestation article par article, motif exigé pour un article abîmé', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><StopScreen tourId="T1" stopId="S-T1" /></AppProvider>)
    await fireEvent.press(await screen.findByTestId('stop-arrive'))
    await fireEvent.press(await screen.findByTestId('start-SV2'))

    await fireEvent.press(await screen.findByTestId('end-SV2'))
    await fireEvent.changeText(screen.getByTestId('item-L1-done'), '1')
    await fireEvent.changeText(screen.getByTestId('item-L1-damaged'), '1')
    await fireEvent.press(screen.getByTestId('execution-save'))
    expect(screen.getByTestId('execution-error')).toHaveTextContent('Précisez le motif pour « Armoire PAX » : tout n’est pas réalisé.')

    await fireEvent.changeText(screen.getByTestId('item-L1-reason'), 'Pied cassé')
    // Le lit : une demi-quantité décimale se saisit (« 0, » puis « 0,5 »), le reste exige un motif.
    await fireEvent.changeText(screen.getByTestId('item-L2-done'), '0,')
    expect(screen.getByTestId('item-L2-done').props.value).toBe('0,')
    await fireEvent.changeText(screen.getByTestId('item-L2-done'), '0,5')
    await fireEvent.press(screen.getByTestId('execution-save'))
    expect(screen.getByTestId('execution-error')).toHaveTextContent('Précisez le motif pour « Lit MALM » : tout n’est pas réalisé.')
    await fireEvent.changeText(screen.getByTestId('item-L2-damaged'), '0.5')
    await fireEvent.changeText(screen.getByTestId('item-L2-reason'), 'Latte fendue')
    await fireEvent.press(screen.getByTestId('execution-save'))

    expect(await screen.findByText(/Durée réelle/)).toBeOnTheScreen()
    const end = (await f.outbox.nextBatch(10)).find((operation) => operation.type === 'tour.service.end')!
    expect(end.payload.items).toEqual([
      { orderLineId: 'L1', done: 1, notDone: 0, missing: 0, damaged: 1, reason: 'Pied cassé' },
      { orderLineId: 'L2', done: 0.5, notDone: 0, missing: 0, damaged: 0.5, reason: 'Latte fendue' },
    ])
  })

  it('déclare une réclamation sur un article, hors ligne', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><StopScreen tourId="T1" stopId="S-T1" /></AppProvider>)

    await fireEvent.press(await screen.findByTestId('claim-SV2'))
    await fireEvent.press(screen.getByTestId('claim-type-missing'))
    await fireEvent.press(screen.getByTestId('claim-article-L2'))
    await fireEvent.changeText(screen.getByTestId('claim-description'), 'Visserie absente')
    await fireEvent.press(screen.getByTestId('claim-save'))

    expect(await screen.findByText('1 réclamation en attente d’envoi')).toBeOnTheScreen()
    expect((await f.outbox.nextBatch(10)).find((operation) => operation.type === 'tour.claim.create')!.payload)
      .toMatchObject({ claimType: 'missing', orderLineId: 'L2', description: 'Visserie absente' })
  })
})
