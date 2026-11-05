import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { AppProvider } from '@/runtime/AppProvider'
import { tourLine } from '@/testing/toursDb'
import { toursFixture } from '@/testing/toursFixture'

import { TourListScreen } from '../TourListScreen'
import { TourPrepareScreen } from '../TourPrepareScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

async function open(fixture: Awaited<ReturnType<typeof toursFixture>>) {
  await render(<AppProvider services={fixture.services}><TourPrepareScreen id="T1" /></AppProvider>)
  await screen.findByTestId('line-B-1')
}

describe('préparation des tournées', () => {
  beforeEach(() => mockPush.mockClear())

  it('liste les tournées du dépôt et ouvre celle qu’on choisit', async () => {
    const fixture = await toursFixture()
    await render(<AppProvider services={fixture.services}><TourListScreen /></AppProvider>)

    expect(await screen.findByText('Marc, VD 123')).toBeOnTheScreen()
    expect(screen.getAllByText('0 / 3')).toHaveLength(1)
    await fireEvent.press(screen.getByTestId('tour-T-JOUR'))

    expect(mockPush).toHaveBeenCalledWith('/depot/tours/T1?depot=D1')
  })

  it('prépare d’un scan, signale le colis d’une autre tournée et le colis inconnu', async () => {
    const fixture = await toursFixture()
    await open(fixture)

    await scan('b-1')
    expect(await screen.findByText('1 / 3')).toBeOnTheScreen()
    expect(screen.getByText('« Prêt » enregistré')).toBeOnTheScreen()
    expect((await fixture.outbox.nextBatch(5))[0]).toMatchObject({ type: 'tour.package.prepare', payload: { servicePackageId: 'OSP1', status: 'prepared', expectedStatus: 'pending' } })

    await scan('B-9')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-9 est sur la tournée T-DEMAIN, pas sur celle-ci.')
    await scan('ZZZ')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis ZZZ n’est dans aucune tournée du dépôt.')
  })

  it('n’efface pas d’un scan l’anomalie signalée par un autre agent : la fiche s’ouvre', async () => {
    const fixture = await toursFixture()
    await fixture.db.transaction((tx) => new EntityCache(fixture.db).applyRows(tx, { tourPackages: [tourLine('OSP2', 'T1', 'B-2', { preparation: 'damaged' })] }, 'depot:D1'))
    await open(fixture)

    await scan('B-2')

    expect(await screen.findByText('Colis B-2')).toBeOnTheScreen()
    expect(await fixture.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('dit la raison du refus d’une préparation en conflit : une anomalie n’est pas « un autre agent »', async () => {
    const fixture = await toursFixture()
    const tour = (await fixture.repository.detail('T1'))!
    const id = await fixture.commands.prepare(tour, tour.lines[0], 'prepared', null)
    await fixture.outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Ce colis est en anomalie : un responsable doit statuer avant de le remettre en circulation.', current: { preparation: 'pending' } }])
    await open(fixture)

    expect(screen.getByText('Ce colis est en anomalie : un responsable doit statuer avant de le remettre en circulation.')).toBeOnTheScreen()
    expect(screen.queryByText(/un autre agent/)).toBeNull()
  })

  it('sans message du serveur, reste neutre sur la cause', async () => {
    const fixture = await toursFixture()
    const tour = (await fixture.repository.detail('T1'))!
    const id = await fixture.commands.prepare(tour, tour.lines[0], 'prepared', null)
    await fixture.outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', current: { preparation: 'pending' } }])
    await open(fixture)

    expect(screen.getByText('Conflit : le serveur a gardé un autre état')).toBeOnTheScreen()
    expect(screen.queryByText(/un autre agent/)).toBeNull()
  })

  it('filtre sur l’emplacement scanné', async () => {
    const fixture = await toursFixture()
    await open(fixture)

    await scan('A-02')

    expect(screen.getByText('Emplacement A-02 : seuls ses colis sont affichés')).toBeOnTheScreen()
    expect(screen.queryByTestId('line-B-1')).toBeNull()
    expect(screen.getByTestId('line-B-2')).toBeOnTheScreen()
  })

  it('signale une anomalie avec commentaire obligatoire', async () => {
    const fixture = await toursFixture()
    await open(fixture)

    await fireEvent.press(screen.getByTestId('line-B-3'))
    await fireEvent.press(screen.getByTestId('status-damaged'))
    await fireEvent.press(screen.getByTestId('prepare-save'))
    expect(screen.getByTestId('prepare-error')).toHaveTextContent('Précisez la raison : le commentaire est obligatoire pour « Endommagé ».')

    await fireEvent.changeText(screen.getByTestId('prepare-comment'), 'Carton éventré')
    await fireEvent.press(screen.getByTestId('prepare-save'))

    expect(await screen.findByText('1 colis signalé')).toBeOnTheScreen()
    expect((await fixture.outbox.nextBatch(5))[0].payload).toMatchObject({ status: 'damaged', comment: 'Carton éventré' })
  })

  it('montre un conflit et l’autre tournée d’un colis, et garde la valeur du serveur', async () => {
    const fixture = await toursFixture()
    await fixture.db.transaction((tx) => new EntityCache(fixture.db).applyRows(tx, { tourPackages: [tourLine('OSP2', 'T1', 'B-2', { alsoOn: ['T-DEMAIN'] })] }, 'depot:D1'))
    const tour = (await fixture.repository.detail('T1'))!
    const id = await fixture.commands.prepare(tour, tour.lines[0], 'prepared', null)
    await fixture.outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Ce colis a déjà été préparé par un autre agent.', current: { preparation: 'missing' } }])
    await open(fixture)

    expect(screen.getByText('Aussi sur T-DEMAIN')).toBeOnTheScreen()
    expect(screen.getByText('Sur le serveur : Manquant')).toBeOnTheScreen()
    expect(screen.getByText('Votre choix : Prêt')).toBeOnTheScreen()
    expect(screen.getByText('Ce colis a déjà été préparé par un autre agent.')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('keep-B-1'))

    expect(screen.queryByText('Sur le serveur : Manquant')).toBeNull()
  })
})
