import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { AppProvider } from '@/runtime/AppProvider'
import { stockFixture } from '@/testing/stockFixture'
import { toursFixture } from '@/testing/toursFixture'

import { PackageDetailScreen } from '../PackageDetailScreen'
import { PackageSearchScreen } from '../PackageSearchScreen'
import { StoreScreen } from '../StoreScreen'
import { TourPrepareScreen } from '../TourPrepareScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

const AGENT = ['mobile.depot.access', 'receptions.view', 'packages.store']

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('rangement', () => {
  it('venu du scanner, la destination est déjà choisie', async () => {
    const fixture = await stockFixture(AGENT)
    await render(<AppProvider services={fixture.services}><StoreScreen depotId="D1" initialLocation="A-02" /></AppProvider>)

    expect(await screen.findByText('Emplacement A-02 : scannez les colis à y ranger')).toBeOnTheScreen()
  })

  it('chaque colis dit où en est son rangement : sur l’appareil, puis reçu par le serveur, jamais confirmé', async () => {
    const fixture = await stockFixture(AGENT)
    await render(<AppProvider services={fixture.services}><StoreScreen depotId="D1" initialLocation="A-02" /></AppProvider>)
    await screen.findByText('Emplacement A-02 : scannez les colis à y ranger')

    await scan('B-1')
    const row = await screen.findByTestId('stored-B-1')
    expect(await within(row).findByText('En attente d’envoi')).toBeOnTheScreen()
    expect(screen.getByText('1 rangement en attente d’envoi')).toBeOnTheScreen()

    const [operation] = await fixture.outbox.nextBatch(5)
    await fixture.outbox.record([{ operationId: operation.operationId, result: 'accepted' }])
    await fixture.runner.sync()

    expect(await within(screen.getByTestId('stored-B-1')).findByText('Reçu par le serveur')).toBeOnTheScreen()
    expect(screen.queryByText('1 rangement en attente d’envoi')).toBeNull()
    expect(screen.queryByText('Confirmé au dépôt')).toBeNull()
  })

  it('un refus `too_old` se dit sur le colis, et sur sa fiche', async () => {
    const fixture = await stockFixture(AGENT)
    const id = await fixture.commands.store('D1', (await fixture.repository.detail('KB-1'))!, (await fixture.repository.findLocation('D1', 'A-01'))!)
    await fixture.outbox.record([{ operationId: id, result: 'rejected', code: 'too_old', message: 'Trop ancien.' }])
    await render(<AppProvider services={fixture.services}><PackageDetailScreen id="KB-1" depotId="D1" /></AppProvider>)

    expect(await screen.findByTestId('store-refused')).toHaveTextContent(/^Rangement refusé par le serveur : Opération trop ancienne/)
  })
})

describe('stock', () => {
  it('sans `receptions.view`, le stock le dit au lieu d’un vide trompeur', async () => {
    const fixture = await stockFixture(['mobile.depot.access', 'packages.store'])
    await render(<AppProvider services={fixture.services}><PackageSearchScreen /></AppProvider>)

    expect(await screen.findByTestId('stock-no-access')).toBeOnTheScreen()
    expect(screen.queryByTestId('open-store')).toBeNull()
  })

  it('venu du scanner sur un code ambigu, la recherche est déjà faite', async () => {
    const fixture = await stockFixture(AGENT)
    await render(<AppProvider services={fixture.services}><PackageSearchScreen initialQuery="B-2" /></AppProvider>)

    expect(await screen.findByTestId('package-B-2')).toBeOnTheScreen()
    expect(screen.queryByTestId('package-B-1')).toBeNull()
  })

  it('une liste vide le dit', async () => {
    const fixture = await stockFixture(AGENT)
    await render(<AppProvider services={fixture.services}><PackageSearchScreen initialQuery="AUCUN" /></AppProvider>)

    expect(await screen.findByTestId('stock-empty')).toBeOnTheScreen()
  })
})

describe('préparation', () => {
  it('venu du scanner : la fiche du colis s’ouvre, rien n’est écrit sans l’agent', async () => {
    const fixture = await toursFixture()
    await render(<AppProvider services={fixture.services}><TourPrepareScreen id="T1" initialCode="B-2" /></AppProvider>)

    expect(await screen.findByText('Colis B-2')).toBeOnTheScreen()
    expect(await fixture.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('un scan prêt reste « enregistré sur l’appareil », en attente d’envoi', async () => {
    const fixture = await toursFixture()
    await render(<AppProvider services={fixture.services}><TourPrepareScreen id="T1" /></AppProvider>)
    await screen.findByTestId('line-B-1')

    await scan('B-1')

    expect(await screen.findByText('Enregistré sur l’appareil')).toBeOnTheScreen()
    expect(screen.getByText('En attente d’envoi')).toBeOnTheScreen()
  })

  it('un refus `too_old` a un libellé clair', async () => {
    const fixture = await toursFixture()
    const tour = (await fixture.repository.detail('T1'))!
    const id = await fixture.commands.prepare(tour, tour.lines[0], 'prepared', null)
    await fixture.outbox.record([{ operationId: id, result: 'rejected', code: 'too_old', message: 'Trop ancien.' }])
    await render(<AppProvider services={fixture.services}><TourPrepareScreen id="T1" /></AppProvider>)

    expect(await screen.findByText(/^« Prêt » refusé par le serveur : Opération trop ancienne/)).toBeOnTheScreen()
  })
})
