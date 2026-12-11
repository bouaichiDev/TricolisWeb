import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { StopScreen } from '../StopScreen'

const mockPush = jest.fn()
const mockBack = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: mockBack }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('react-native-view-shot', () => ({ captureRef: jest.fn(async () => 'file:///tmp/signature.png') }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn(async () => ({ path: 'file:///docs/sig.png', sha256: 'a'.repeat(64) })) }))

async function fixture() {
  const driver = await driverDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery,
    referentials: await new EntityCache(driver.db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  await render(<AppProvider services={fake.services}><StopScreen tourId="T1" stopId="S-T1" /></AppProvider>)
  return { ...fake, ...driver }
}

async function arrived() {
  const f = await fixture()
  await fireEvent.press(await screen.findByTestId('stop-arrive'))
  await screen.findByTestId('stop-complete')
  return f
}

describe('l’arrêt, en sections', () => {
  beforeEach(() => { mockPush.mockClear(); mockBack.mockClear() })

  it('a ses sections, de qui à quoi, et un retour par l’en-tête', async () => {
    await fixture()

    expect(await screen.findByText('Client et destinataire')).toBeOnTheScreen()
    expect(screen.getByText('Adresse et créneau')).toBeOnTheScreen()
    expect(screen.getByText('Colis')).toBeOnTheScreen()
    expect(screen.getByText('Prestations')).toBeOnTheScreen()
    expect(screen.getByText('Preuves et réclamations')).toBeOnTheScreen()
    expect(screen.getByText('Rue du Lac 4, 1003 Lausanne')).toBeOnTheScreen()
    expect(screen.getByText('Étage 3')).toBeOnTheScreen()
    expect(screen.getByText('Code 1234')).toBeOnTheScreen()
    expect(screen.getByLabelText('Appeler Anne Dupont')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('header-back'))
    expect(mockBack).toHaveBeenCalled()
  })

  it('n’offre aucun geste de colis ni d’issue avant d’être arrivé', async () => {
    await fixture()
    await screen.findByTestId('stop-arrive')

    expect(screen.queryByTestId('deliver-B-3')).toBeNull()
    expect(screen.queryByTestId('outcome-open-SV1')).toBeNull()
    expect(screen.queryByTestId('start-SV2')).toBeNull()
    expect(screen.queryByTestId('proof-SV1')).toBeNull()
  })

  it('signale un colis dans une feuille : le motif exigé, puis en attente d’envoi', async () => {
    const f = await arrived()

    await fireEvent.press(screen.getByTestId('report-B-3'))
    await fireEvent.press(screen.getByTestId('report-B-3-refused'))
    expect(screen.getByText('Précisez le motif : il est obligatoire pour « Refusé ».')).toBeOnTheScreen()
    expect((await f.outbox.nextBatch(5)).filter((operation) => operation.type === 'tour.package.deliver')).toEqual([])

    await fireEvent.changeText(screen.getByTestId('report-reason-B-3'), 'Client absent')
    await fireEvent.press(screen.getByTestId('report-B-3-refused'))

    expect(await screen.findByTestId('line-pending-B-3')).toBeOnTheScreen()
    expect(screen.queryByTestId('report-B-3-refused')).toBeNull()
    expect((await f.outbox.nextBatch(5)).find((operation) => operation.type === 'tour.package.deliver')!.payload).toMatchObject({ status: 'refused', reason: 'Client absent' })
  })

  it('saisit une issue dans une feuille, avec le motif exigé', async () => {
    const f = await arrived()

    await fireEvent.press(screen.getByTestId('outcome-open-SV1'))
    await fireEvent.press(screen.getByTestId('outcome-SV1-failed'))
    expect(screen.getByText('Précisez le motif : il est obligatoire pour « Échec ».')).toBeOnTheScreen()

    await fireEvent.changeText(screen.getByTestId('outcome-reason-SV1'), 'Client absent')
    await fireEvent.press(screen.getByTestId('outcome-SV1-failed'))

    expect(await screen.findByText('« Échec » en attente d’envoi')).toBeOnTheScreen()
    expect(screen.queryByTestId('outcome-open-SV1')).toBeNull()
    expect((await f.outbox.nextBatch(5)).find((operation) => operation.type === 'tour.service.close')!.payload).toMatchObject({ status: 'failed', reason: 'Client absent' })
  })

  it('l’action de la prestation suit son état : démarrer, puis terminer', async () => {
    await arrived()
    const card = () => within(screen.getByTestId('service-SV2'))

    expect(card().getByText('Commencer la prestation')).toBeOnTheScreen()
    await fireEvent.press(card().getByTestId('articles-SV2'))
    expect(card().getByText('Armoire PAX × 2')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('start-SV2'))

    // En cours, elle passe en tête de l'arrêt, avec son chronomètre et son début, provisoire tant qu'il n'est pas envoyé.
    const running = within(await screen.findByTestId('running-SV2'))
    expect(running.getByTestId('end-SV2')).toBeOnTheScreen()
    expect(screen.queryByTestId('start-SV2')).toBeNull()
    expect(running.getByText(/^Commencée à/)).toBeOnTheScreen()
    expect(running.getByTestId('chrono-SV2')).toHaveProp('accessibilityLabel', 'Temps écoulé : 0 min')
    expect(running.getByText('Début enregistré sur l’appareil, en attente d’envoi')).toBeOnTheScreen()
    expect(running.getByText('Armoire PAX × 2')).toBeOnTheScreen()
  })

  it('passe un arrêt dans une feuille : pas sans motif', async () => {
    const f = await fixture()

    await fireEvent.press(await screen.findByTestId('stop-skip'))
    expect(screen.getByTestId('stop-skip-confirm')).toBeDisabled()
    await fireEvent.changeText(screen.getByTestId('stop-skip-reason'), 'Accès fermé')
    await fireEvent.press(screen.getByTestId('stop-skip-confirm'))

    expect(await screen.findByTestId('stop-waiting')).toHaveTextContent('Arrêt passé, en attente d’envoi')
    expect((await f.outbox.nextBatch(5)).at(-1)).toMatchObject({ type: 'tour.stop.skip', payload: { reason: 'Accès fermé' } })
  })

  it('fin de prestation : le motif n’apparaît que si les règles l’exigent, les boutons restent cohérents, le résumé suit', async () => {
    await arrived()
    await fireEvent.press(screen.getByTestId('start-SV2'))
    await fireEvent.press(await screen.findByTestId('end-SV2'))

    expect(screen.queryByTestId('item-L1-reason')).toBeNull()
    expect(screen.queryByTestId('execution-unassigned')).toBeNull()
    expect(within(screen.getByTestId('execution-total-done')).getByText('3')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('item-L1-damaged-plus'))
    expect(screen.getByTestId('item-L1-damaged').props.value).toBe('1')
    expect(screen.getByTestId('item-L1-done').props.value).toBe('1')
    expect(screen.getByTestId('item-L1-reason')).toBeOnTheScreen()
    expect(within(screen.getByTestId('execution-total-damaged')).getByText('1')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('item-L1-damaged-minus'))
    expect(screen.queryByTestId('item-L1-reason')).toBeNull()

    await fireEvent.press(screen.getByTestId('item-L1-done-minus'))
    expect(screen.getByTestId('execution-unassigned')).toHaveTextContent('Reste à affecter : 1')
  })

  it('fin de prestation : un total qui dépasse est refusé et se voit sur l’article', async () => {
    const f = await arrived()
    await fireEvent.press(screen.getByTestId('start-SV2'))
    await fireEvent.press(await screen.findByTestId('end-SV2'))

    await fireEvent.changeText(screen.getByTestId('item-L1-damaged'), '1')
    await fireEvent.press(screen.getByTestId('execution-save'))

    expect(screen.getByTestId('execution-error')).toHaveTextContent('Les quantités dépassent celles de « Armoire PAX ».')
    expect((await f.outbox.nextBatch(10)).filter((operation) => operation.type === 'tour.service.end')).toEqual([])
  })
})
