import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { AppProvider } from '@/runtime/AppProvider'
import { stockPackage } from '@/testing/stockDb'
import { stockFixture } from '@/testing/stockFixture'

import { PackageDetailScreen } from '../PackageDetailScreen'
import { PackageSearchScreen } from '../PackageSearchScreen'
import { StoreScreen } from '../StoreScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

const AGENT = ['mobile.depot.access', 'receptions.view', 'packages.store']

describe('colis du dépôt', () => {
  beforeEach(() => mockPush.mockClear())

  it('recherche un colis, ouvre celui qu’on scanne, signale un colis d’un autre dépôt', async () => {
    const fixture = await stockFixture(AGENT)
    await render(<AppProvider services={fixture.services}><PackageSearchScreen /></AppProvider>)

    await fireEvent.changeText(await screen.findByTestId('package-search'), 'cmd-42')
    expect(await screen.findByTestId('package-B-2')).toBeOnTheScreen()
    expect(screen.getByTestId('package-B-1')).toBeOnTheScreen()

    await scan('F-1')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis F-1 n’est pas dans ce dépôt.')

    await scan('b-1')
    expect(mockPush).toHaveBeenCalledWith('/depot/packages/KB-1?depot=D1')
  })

  it('ne choisit pas entre deux colis du même code : il les liste', async () => {
    const fixture = await stockFixture(AGENT)
    await fixture.db.transaction((tx) => new EntityCache(fixture.db).applyRows(tx, { packages: [stockPackage('B-1', { id: 'KB-1-BIS' })] }, 'depot:D1'))
    await render(<AppProvider services={fixture.services}><PackageSearchScreen /></AppProvider>)
    await screen.findByTestId('package-search')

    await scan('B-1')

    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Plusieurs colis portent le code B-1 : choisissez-le dans la liste.')
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('montre la fiche : commande, emplacement, contenu, et réimprime l’étiquette', async () => {
    const fixture = await stockFixture(AGENT)
    await render(<AppProvider services={fixture.services}><PackageDetailScreen id="KB-2" depotId="D1" /></AppProvider>)

    expect(await screen.findByText('Commande CMD-42, IKEA')).toBeOnTheScreen()
    expect(screen.getByText('Emplacement A-02')).toBeOnTheScreen()
    expect(screen.getByText('1 × Armoire PAX')).toBeOnTheScreen()
    expect(screen.getByText('Carton · 12.5 kg')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('print-label'))
    expect(fixture.printed).toEqual([['KB-2', 'D1']])

    fixture.printer.fail = true
    await fireEvent.press(screen.getByTestId('print-label'))
    expect(await screen.findByText('Impression impossible : l’étiquette se télécharge en ligne. Vérifiez le réseau.')).toBeOnTheScreen()
  })

  it('montre un conflit d’emplacement et garde la valeur du serveur', async () => {
    const fixture = await stockFixture(AGENT)
    const id = await fixture.commands.store('D1', (await fixture.repository.detail('KB-1'))!, (await fixture.repository.findLocation('D1', 'A-01'))!)
    await fixture.outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Ce colis a été rangé ailleurs entre-temps.', current: { locationCode: 'A-02' } }])
    await render(<AppProvider services={fixture.services}><PackageDetailScreen id="KB-1" depotId="D1" /></AppProvider>)

    expect(await screen.findByText('Sur le serveur : A-02')).toBeOnTheScreen()
    expect(screen.getByText('Votre rangement : A-01')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('keep-store'))

    expect(screen.queryByText('Sur le serveur : A-02')).toBeNull()
    expect(await fixture.outbox.counts()).toMatchObject({ conflict: 0, resolved: 1 })
  })

  it('range : emplacement d’abord, puis les colis enchaînés', async () => {
    const fixture = await stockFixture(AGENT)
    await render(<AppProvider services={fixture.services}><StoreScreen depotId="D1" /></AppProvider>)

    await scan('Z-99')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('L’emplacement Z-99 n’existe pas dans ce dépôt, ou il est fermé.')

    await scan('LOC-A02')
    expect(screen.getByText('Emplacement A-02 : scannez les colis à y ranger')).toBeOnTheScreen()
    await scan('B-2')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-2 est déjà à cet emplacement.')
    await scan('F-1')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis F-1 n’est pas dans ce dépôt.')
    await scan('B-1')

    expect(await screen.findByText('1 rangement en attente d’envoi')).toBeOnTheScreen()
    expect(screen.getByText('Rangement en A-02 enregistré')).toBeOnTheScreen()
    expect((await fixture.outbox.nextBatch(5))[0]).toMatchObject({ type: 'package.store', payload: { packageId: 'KB-1', locationId: 'L2', expectedLocationId: null } })
  })

  it('un colis déchargé sorti du stock (tombstone) ne casse ni la recherche, ni le rangement, ni la fiche', async () => {
    const fixture = await stockFixture(AGENT)
    await fixture.db.transaction((tx) => new EntityCache(fixture.db).remove(tx, 'package', 'KB-1', 'depot:D1'))

    const search = await render(<AppProvider services={fixture.services}><PackageSearchScreen /></AppProvider>)
    expect(await screen.findByTestId('package-B-2')).toBeOnTheScreen()
    expect(screen.queryByTestId('package-B-1')).toBeNull()
    await scan('B-1')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-1 n’est pas dans ce dépôt.')
    await search.unmount()

    const store = await render(<AppProvider services={fixture.services}><StoreScreen depotId="D1" /></AppProvider>)
    await scan('LOC-A02')
    await scan('B-1')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-1 n’est pas dans ce dépôt.')
    expect(await fixture.outbox.counts()).toMatchObject({ pending: 0 })
    await store.unmount()

    await render(<AppProvider services={fixture.services}><PackageDetailScreen id="KB-1" depotId="D1" /></AppProvider>)
    expect(await screen.findByText('Colis introuvable sur l’appareil : synchronisez.')).toBeOnTheScreen()
  })

  it('n’offre ni rangement ni étiquette sans le droit', async () => {
    const fixture = await stockFixture(['mobile.depot.access', 'receptions.view'])
    await render(<AppProvider services={fixture.services}><PackageDetailScreen id="KB-2" depotId="D1" /></AppProvider>)

    await screen.findByText('Emplacement A-02')
    expect(screen.queryByTestId('print-label')).toBeNull()
  })
})
