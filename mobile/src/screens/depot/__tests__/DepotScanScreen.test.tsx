import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { AppProvider } from '@/runtime/AppProvider'
import { depotReturnsDb } from '@/testing/depotReturnsDb'
import { fakeServices, profile } from '@/testing/fakeServices'
import { receptionDb } from '@/testing/receptionDb'
import { stockDb, stockPackage } from '@/testing/stockDb'
import { tourLine, toursDb } from '@/testing/toursDb'

import { DepotScanScreen } from '../DepotScanScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush }),
  useFocusEffect: (effect: () => void) => { jest.requireActual('react').useEffect(effect, [effect]) },
}))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))

const AGENT = ['mobile.depot.access', 'receptions.view', 'receptions.check', 'packages.store', 'tours.prepare', 'tours.receive_returns']

async function open(permissions = AGENT, depots = [{ id: 'D1', name: 'Paris Nord', code: 'PAR' }]) {
  const receptions = await receptionDb()
  const stock = await stockDb()
  const tours = await toursDb()
  const depotReturns = await depotReturnsDb()
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't', profile: profile({ permissions, depots }) }],
    receptions, stock, tours, depotReturns, referentials: await new EntityCache(tours.db).referential(),
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })
  await render(<AppProvider services={fake.services}><DepotScanScreen /></AppProvider>)
  mockPush.mockClear()
  return { ...fake, receptions, stock, tours, depotReturns }
}

async function scan(code: string) {
  await fireEvent.changeText(await screen.findByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('scanner du dépôt', () => {
  it('prêt à scanner', async () => {
    await open()
    expect(await screen.findByTestId('scan-camera')).toBeOnTheScreen()
  })

  it('sans dépôt affecté : rien à scanner', async () => {
    await open(AGENT, [])
    expect(await screen.findByTestId('scan-no-depot')).toBeOnTheScreen()
    expect(screen.queryByTestId('scan-field')).toBeNull()
  })

  it('un emplacement ouvre le rangement, sa destination déjà choisie', async () => {
    await open()
    await scan('LOC-A01')
    expect(await screen.findByText('Emplacement')).toBeOnTheScreen()
    expect(mockPush).toHaveBeenCalledWith('/depot/store?depot=D1&location=A-01')
  })

  it('un emplacement sans le droit de ranger : le dit, sans aller plus loin', async () => {
    await open(['mobile.depot.access', 'receptions.view'])
    await scan('LOC-A01')
    expect(await screen.findByTestId('scan-feedback')).toHaveTextContent('Vous n’avez pas le droit de ranger : aucun geste à faire ici.')
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('plusieurs gestes : ils s’offrent, le travail d’abord, et chacun mène à son écran sans rien écrire', async () => {
    const { receptions, tours, stock } = await open()
    await scan('B-1')

    await fireEvent.press(await screen.findByTestId('scan-go-check'))
    await fireEvent.press(screen.getByTestId('scan-go-prepare'))
    await fireEvent.press(screen.getByTestId('scan-go-package'))

    expect(mockPush.mock.calls.map(([href]) => href)).toEqual(['/depot/receptions/R1?check=B-1', '/depot/tours/T1?depot=D1&line=B-1', '/depot/packages/KB-1?depot=D1'])
    expect(await receptions.outbox.counts()).toMatchObject({ pending: 0 })
    expect(await tours.outbox.counts()).toMatchObject({ pending: 0 })
    expect(await stock.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('un colis du retour mène à sa confirmation, seule', async () => {
    const { depotReturns } = await open()
    await scan('R-2')
    expect(mockPush).toHaveBeenCalledWith('/depot/returns/T5?confirm=R-2')
    expect(await depotReturns.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('deux colis du même code : jamais au hasard', async () => {
    const { stock } = await open(['mobile.depot.access', 'receptions.view'])
    await stock.db.transaction((tx) => new EntityCache(stock.db).applyRows(tx, { packages: [stockPackage('B-1', { id: 'KB-1-BIS' })] }, 'depot:D1'))
    await scan('B-1')

    expect(await screen.findByTestId('scan-feedback')).toHaveTextContent('Plusieurs colis portent ce code : choisissez le bon dans le stock.')
    await fireEvent.press(screen.getByTestId('scan-go-search'))
    expect(mockPush.mock.calls).toEqual([['/depot/packages?q=B-1']])
  })

  it('un code inconnu le dit franchement', async () => {
    await open()
    await scan('ZZZ')
    expect(await screen.findByTestId('scan-feedback')).toHaveTextContent(/^Ce code n’est ni un colis ni un emplacement connus/)
    expect(screen.getByText('ZZZ')).toBeOnTheScreen()
  })

  it('un colis chargé sur une tournée se dit dans le camion, pas inconnu', async () => {
    const { tours } = await open()
    await tours.db.run("UPDATE referentials SET data = json_set(data, '$.settings.loading', json('{\"loaded\":\"loaded\"}'))")
    await tours.db.transaction((tx) => new EntityCache(tours.db).applyRows(tx, { tourPackages: [tourLine('OSP7', 'T1', 'H-7', { preparation: 'loaded' })] }, 'depot:D1'))
    await scan('H-7')

    expect(await screen.findByTestId('scan-feedback')).toHaveTextContent('Ce colis est chargé sur la tournée T-JOUR : il se décharge d’abord, le dépôt le confirme ensuite.')
  })

  it('les gestes suivent les permissions reçues', async () => {
    await open(['mobile.depot.access', 'receptions.view'])
    await scan('B-1')

    // Sans constat ni préparation permis, la fiche est le seul geste : elle s'ouvre.
    expect(mockPush).toHaveBeenCalledWith('/depot/packages/KB-1?depot=D1')
    expect(screen.queryByTestId('scan-go-check')).toBeNull()
    expect(screen.getByTestId('scan-go-package')).toBeOnTheScreen()
  })
})
