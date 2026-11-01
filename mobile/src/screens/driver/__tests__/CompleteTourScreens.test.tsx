import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { closedStop, completionDb } from '@/testing/completionDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { StopScreen } from '../StopScreen'
import { TourStopsScreen } from '../TourStopsScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

async function fixture() {
  const driver = await completionDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery, returns: driver.returns,
    referentials: await new EntityCache(driver.db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

const show = (f: Awaited<ReturnType<typeof fixture>>, tourId = 'T2') => render(<AppProvider services={f.services}><TourStopsScreen tourId={tourId} /></AppProvider>)

describe('terminer la tournée', () => {
  it('n’est offert ni avant le départ, ni à une tournée terminée ; une tournée en cours trop ancienne, servie en retour seul, peut se clôturer', async () => {
    const f = await fixture()
    await show(f, 'T1')
    expect(await screen.findByTestId('stop-1')).toBeOnTheScreen()
    expect(screen.queryByTestId('complete-open')).toBeNull()
    screen.unmount()

    await f.tour('T2', { returnOnly: true })
    await show(f)
    expect(await screen.findByTestId('stops-return-only')).toBeOnTheScreen()
    expect(await screen.findByTestId('complete-open')).toBeOnTheScreen()
    screen.unmount()

    await f.tour('T2', { returnOnly: true, status: 'completed' })
    await show(f)
    expect(await screen.findByTestId('stops-return-only')).toBeOnTheScreen()
    expect(screen.queryByTestId('complete-open')).toBeNull()
    screen.unmount()

    await f.tour('T2', { returnOnly: false, status: 'completed' })
    await show(f)
    expect(await screen.findByTestId('open-truck')).toBeOnTheScreen()
    expect(screen.queryByTestId('complete-open')).toBeNull()
  })

  it('montre le récapitulatif, exige le motif, puis dit « en attente d’envoi » sans prétendre que c’est clôturé', async () => {
    const f = await fixture()
    await show(f)

    await fireEvent.press(await screen.findByTestId('complete-open'))

    expect(screen.getByTestId('complete-count-delivered')).toHaveTextContent('Livré : 1')
    expect(screen.getByTestId('complete-count-refused')).toHaveTextContent('Refusé : 1')
    expect(screen.getByTestId('complete-count-not_delivered')).toHaveTextContent('Non livré : 1')
    expect(within(screen.getByTestId('complete-anomaly-on_truck')).getByText('1 colis encore dans le camion : R-1')).toBeOnTheScreen()
    expect(screen.getByTestId('complete-anomaly-return_not_submitted')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('complete-confirm'))
    expect(screen.getByTestId('complete-error')).toHaveTextContent(/^Précisez le motif/)
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })

    await fireEvent.changeText(screen.getByTestId('complete-reason'), 'Client absent')
    await fireEvent.press(screen.getByTestId('complete-confirm'))

    expect(await screen.findByText('Clôture en attente d’envoi : le serveur ne l’a pas encore confirmée.')).toBeOnTheScreen()
    expect(screen.queryByText('Tournée clôturée')).toBeNull()
    expect(screen.queryByTestId('complete-open')).toBeNull()
    expect((await f.outbox.nextBatch(5)).at(-1)).toMatchObject({ type: 'tour.complete', payload: { reason: 'Client absent' } })
  })

  it('après l’accusé, dit « Tournée clôturée » et passe au retour seul', async () => {
    const f = await fixture()
    const id = await f.commands.complete(await f.completion(), 'x')
    await f.outbox.record([{ operationId: id, result: 'accepted', data: { id: 'T2', status: 'completed', returnOnly: true, return: { submittedAt: null, reconciledAt: null } } }])
    await show(f)

    expect(await screen.findByText('Tournée clôturée')).toBeOnTheScreen()
    expect(screen.getByTestId('stops-return-only')).toBeOnTheScreen()
    expect(screen.queryByTestId('stop-1')).toBeNull()
    expect(screen.queryByTestId('complete-open')).toBeNull()
    expect(screen.getByTestId('open-truck')).toBeOnTheScreen()
  })

  it('un arrêt ouvert empêche de confirmer et dit pourquoi', async () => {
    const f = await fixture()
    await f.cache.put(undefined, 'tour_stop', closedStop({ status: 'arrived', can: { arrive: false, complete: true, skip: true } }), 'driver', 'T2')
    await show(f)

    await fireEvent.press(await screen.findByTestId('complete-open'))

    expect(screen.getByTestId('complete-blocking-open_stops')).toHaveTextContent(/^Terminez ou passez ces arrêts/)
    expect(screen.getByTestId('complete-stop-1')).toHaveTextContent('Arrêt 1 · Mme Dupont')
    expect(screen.getByTestId('complete-confirm')).toBeDisabled()
    expect(screen.queryByTestId('complete-reason')).toBeNull()
  })

  it('sans anomalie, confirme sans motif', async () => {
    const f = await fixture()
    for (const code of ['R-1', 'R-2', 'R-3']) await f.line(code, 'delivered')
    await show(f)

    await fireEvent.press(await screen.findByTestId('complete-open'))
    expect(screen.queryByTestId('complete-reason')).toBeNull()
    expect(screen.getByTestId('complete-no-anomaly')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('complete-confirm'))

    expect(await screen.findByTestId('completion-state')).toHaveTextContent(/^Clôture en attente d’envoi/)
  })

  it('montre le refus du serveur et permet de réessayer', async () => {
    const f = await fixture()
    const id = await f.commands.complete(await f.completion(), 'x')
    await f.outbox.record([{ operationId: id, result: 'rejected', code: 'invalid', message: 'Des arrêts ne sont ni terminés ni passés (arrêt 1).' }])
    await show(f)

    expect(await screen.findByTestId('completion-refused')).toHaveTextContent('Clôture refusée par le serveur : Des arrêts ne sont ni terminés ni passés (arrêt 1).')
    await fireEvent.press(screen.getByTestId('complete-open'))
    expect(screen.getByTestId('complete-refused')).toHaveTextContent(/Des arrêts ne sont ni terminés ni passés \(arrêt 1\)\.$/)
    await fireEvent.changeText(screen.getByTestId('complete-reason'), 'Vérifié')
    await fireEvent.press(screen.getByTestId('complete-confirm'))

    expect(await screen.findByTestId('completion-state')).toHaveTextContent(/^Clôture en attente d’envoi/)
    expect(screen.queryByTestId('completion-refused')).toBeNull()
  })

  it('à l’arrêt, plus aucun geste ne se saisit quand la clôture attend l’envoi', async () => {
    const f = await fixture()
    await f.commands.complete(await f.completion(), 'x')
    await render(<AppProvider services={f.services}><StopScreen tourId="T2" stopId="S-T2" /></AppProvider>)

    expect(await screen.findByTestId('stop-closing')).toHaveTextContent(/^Clôture en attente d’envoi/)
    expect(screen.queryByTestId('claim-SV3')).toBeNull()
    expect(screen.queryByTestId('stop-skip')).toBeNull()
  })
})
