import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'
import { tourLine } from '@/testing/toursDb'

import { DriverTourListScreen } from '../DriverTourListScreen'
import { LoadingScreen } from '../LoadingScreen'
import { StopScreen } from '../StopScreen'
import { TourStopsScreen } from '../TourStopsScreen'
import { TruckScreen } from '../TruckScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

async function fixture() {
  const driver = await driverDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery, returns: driver.returns,
    referentials: await new EntityCache(driver.db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  const tour = (id: string, patch: Record<string, unknown>) => driver.db.run("UPDATE entities SET data = json_patch(data, ?) WHERE type = 'tour' AND id = ?", [JSON.stringify(patch), id])
  return { ...fake, ...driver, tour }
}

const show = (f: Awaited<ReturnType<typeof fixture>>, element: React.ReactElement) => render(<AppProvider services={f.services}>{element}</AppProvider>)

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('tournée en retour seul', () => {
  beforeEach(() => mockPush.mockClear())

  it('la liste la montre « Retour à terminer » et ouvre le camion ; une tournée active ouvre le chargement', async () => {
    const f = await fixture()
    await f.tour('T2', { status: 'completed', returnOnly: true })
    await show(f, <DriverTourListScreen />)

    const returning = await screen.findByTestId('tour-T-RETOUR')
    expect(within(returning).getByText('Retour à terminer')).toBeOnTheScreen()
    expect(within(returning).queryByText(/chargés$/)).toBeNull()
    expect(within(screen.getByTestId('tour-T-MOI')).queryByText('Retour à terminer')).toBeNull()

    await fireEvent.press(returning)
    expect(mockPush).toHaveBeenLastCalledWith('/driver/truck/T2')
    await fireEvent.press(screen.getByTestId('tour-T-MOI'))
    expect(mockPush).toHaveBeenLastCalledWith('/driver/tours/T1')
  })

  it.each(['in_progress', 'completed', 'cancelled'])('n’offre aucun arrêt, statut %s : le camion seulement', async (status) => {
    const f = await fixture()
    await f.tour('T1', { status, returnOnly: true })
    await show(f, <TourStopsScreen tourId="T1" />)

    expect(await screen.findByTestId('stops-return-only')).toHaveTextContent('Cette tournée est à décharger : plus rien à livrer.')
    expect(screen.queryByTestId('stop-1')).toBeNull()
    await fireEvent.press(screen.getByTestId('open-truck'))
    expect(mockPush).toHaveBeenCalledWith('/driver/truck/T1')
  })

  it('un arrêt déjà ouvert n’offre plus aucune action', async () => {
    const f = await fixture()
    await f.tour('T1', { returnOnly: true })
    await show(f, <StopScreen tourId="T1" stopId="S-T1" />)

    expect(await screen.findByText('Arrêt introuvable sur l’appareil : synchronisez.')).toBeOnTheScreen()
    expect(screen.queryByTestId('stop-arrive')).toBeNull()
    expect(screen.queryByTestId('stop-skip')).toBeNull()
  })

  it('le chargement n’offre ni scan, ni départ, ni arrêts : le camion seulement', async () => {
    const f = await fixture()
    await f.tour('T1', { returnOnly: true })
    await show(f, <LoadingScreen id="T1" />)

    await fireEvent.press(await screen.findByTestId('open-truck'))
    expect(mockPush).toHaveBeenCalledWith('/driver/truck/T1')
    expect(screen.queryByTestId('scan-field')).toBeNull()
    expect(screen.queryByTestId('depart-open')).toBeNull()
    expect(screen.queryByTestId('open-stops')).toBeNull()
  })

  it('le camion s’ouvre sur une tournée terminée : déchargement et fin du déchargement restent, rien à livrer', async () => {
    const f = await fixture()
    await f.tour('T2', { status: 'completed', returnOnly: true, actualStartAt: null })
    await show(f, <TruckScreen tourId="T2" />)

    await fireEvent.press(await screen.findByTestId('unload-R-1'))
    await fireEvent.press(screen.getByTestId('unload-save'))

    expect(await screen.findByTestId('truck-pending-R-1')).toBeOnTheScreen()
    expect(screen.queryByTestId('group-toDeliver')).toBeNull()
    expect(screen.getByTestId('return-submit-open')).toBeOnTheScreen()
    expect((await f.outbox.nextBatch(5))[0]).toMatchObject({ type: 'tour.package.unload', payload: { servicePackageId: 'OSP21' } })
  })
})

describe('colis replanifié au camion', () => {
  const NO_STOP = { id: null, sequence: null, name: null, city: null }

  it('s’affiche « Replanifié », sans arrêt ; se scanne, et compte parmi ceux qui restent', async () => {
    const f = await fixture()
    await f.db.transaction((tx) => new EntityCache(f.db).applyRows(tx, { tourPackages: [tourLine('OSP9', 'T2', 'R-9', { preparation: 'loaded', replanned: true, stop: NO_STOP })] }, 'driver'))
    await show(f, <TruckScreen tourId="T2" />)

    const row = within(await screen.findByTestId('truck-line-R-9'))
    expect(row.getByText('Replanifié · IKEA')).toBeOnTheScreen()
    expect(within(screen.getByTestId('group-toReturn')).getByTestId('truck-line-R-9')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('return-submit-open'))
    expect(screen.getByTestId('return-remaining-R-9')).toHaveTextContent('R-9 · Chargé · replanifié')
    await fireEvent.press(screen.getByText('Annuler', { includeHiddenElements: false }))

    await scan('R-9')
    expect(screen.getByText('Décharger R-9')).toBeOnTheScreen()
  })
})

describe('fin du déchargement', () => {
  it('après un refus, le motif et le message du serveur restent, même sans colis restant ici', async () => {
    const f = await fixture()
    await f.db.run("UPDATE entities SET data = json_set(data, '$.preparation', 'unloaded') WHERE type = 'tour_package' AND json_extract(data, '$.tourId') = 'T2' AND json_extract(data, '$.preparation') IN ('loaded', 'refused', 'not_delivered')")
    const id = await f.returns.commands.submit((await f.returns.repository.inventory('T2'))!, null)
    await f.outbox.record([{ operationId: id, result: 'rejected', code: 'invalid', message: 'Des colis sont encore dans le camion (R-1).' }])
    await show(f, <TruckScreen tourId="T2" />)

    await fireEvent.press(await screen.findByTestId('return-submit-open'))

    expect(screen.getByTestId('return-submit-refused')).toHaveTextContent('Refusée par le serveur : Des colis sont encore dans le camion (R-1).')
    await fireEvent.changeText(screen.getByTestId('return-reason'), 'R-1 relivré demain')
    await fireEvent.press(screen.getByTestId('return-submit'))
    expect(await screen.findByTestId('return-step')).toHaveTextContent('Fin du déchargement en attente d’envoi')
    expect((await f.outbox.nextBatch(5)).at(-1)).toMatchObject({ type: 'tour.return.submit', payload: { reason: 'R-1 relivré demain' } })
  })

  it('sans refus ni colis restant, pas de motif à saisir', async () => {
    const f = await fixture()
    await f.db.run("UPDATE entities SET data = json_set(data, '$.preparation', 'unloaded') WHERE type = 'tour_package' AND json_extract(data, '$.tourId') = 'T2' AND json_extract(data, '$.preparation') IN ('loaded', 'refused', 'not_delivered')")
    await show(f, <TruckScreen tourId="T2" />)

    await fireEvent.press(await screen.findByTestId('return-submit-open'))

    expect(screen.queryByTestId('return-reason')).toBeNull()
    expect(screen.queryByTestId('return-submit-refused')).toBeNull()
  })

  it('avant le départ : pas de fin du déchargement, et l’écran dit pourquoi', async () => {
    const f = await fixture()
    await show(f, <TruckScreen tourId="T1" />)

    expect(await screen.findByTestId('return-not-departed')).toHaveTextContent('Cette tournée n’est pas encore partie : le déchargement se déclare après le départ.')
    expect(screen.queryByTestId('return-submit-open')).toBeNull()
  })
})
