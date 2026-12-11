import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { depotReturnsDb } from '@/testing/depotReturnsDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { DepotDashboard } from '../DepotDashboard'
import { ReturnDetailScreen } from '../ReturnDetailScreen'
import { ReturnListScreen } from '../ReturnListScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

async function fixture(permissions = ['mobile.depot.access', 'tours.receive_returns']) {
  const depot = await depotReturnsDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ permissions, depots: [{ id: 'D1', name: 'Paris Nord', code: 'PAR' }] }) }],
    depotReturns: { repository: depot.repository, commands: depot.commands },
    referentials: await new EntityCache(depot.db).referential(),
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })
  return { ...fake, ...depot }
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('retours de tournée au dépôt', () => {
  beforeEach(() => mockPush.mockClear())

  it('ouvre les retours depuis l’accueil, seulement avec le droit de les réceptionner', async () => {
    const f = await fixture()
    const { unmount } = await render(<AppProvider services={f.services}><DepotDashboard /></AppProvider>)
    await fireEvent.press(await screen.findByTestId('open-returns'))
    expect(mockPush).toHaveBeenCalledWith('/depot/returns')
    await unmount()

    const without = await fixture(['mobile.depot.access'])
    await render(<AppProvider services={without.services}><DepotDashboard /></AppProvider>)
    expect(await screen.findByTestId('open-sync')).toBeOnTheScreen()
    expect(screen.queryByTestId('open-returns')).toBeNull()
  })

  it('liste les retours ouverts : chauffeur, déchargement, colis déchargés, confirmés, attendus', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><ReturnListScreen /></AppProvider>)

    const declared = await screen.findByTestId('return-T-RETOUR')
    expect(within(declared).getByText('Déchargement déclaré')).toBeOnTheScreen()
    expect(within(declared).getByText('4 déchargés, 2 confirmés, 5 attendus')).toBeOnTheScreen()
    expect(within(declared).getByText('1 écart')).toBeOnTheScreen()
    expect(within(screen.getByTestId('return-T-ENCOURS')).getByText('Déchargement en cours')).toBeOnTheScreen()

    await fireEvent.press(declared)
    expect(mockPush).toHaveBeenCalledWith('/depot/returns/T5')
  })

  it('dit qu’il n’y a aucun retour à rapprocher', async () => {
    const f = await fixture()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourReturns: [] }, 'depot:D1'))
    await render(<AppProvider services={f.services}><ReturnListScreen /></AppProvider>)

    expect(await screen.findByTestId('returns-empty')).toHaveTextContent('Aucun retour à rapprocher pour ce dépôt.')
  })

  it('confirme un colis endommagé d’un scan, puis clôture avec un colis manquant : motifs exigés', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><ReturnDetailScreen tourId="T5" /></AppProvider>)
    expect(await screen.findByText('À confirmer (3)')).toBeOnTheScreen()
    expect(within(screen.getByTestId('return-line-R-5')).getByText('État différent de celui du chauffeur')).toBeOnTheScreen()

    await scan('ZZZ')
    expect(screen.getByTestId('return-notice')).toHaveTextContent('Le colis ZZZ n’est pas dans ce retour : rien n’est enregistré.')
    await scan('R-9')
    expect(screen.getByTestId('return-notice')).toHaveTextContent('Le colis R-9 revient de la tournée T-ENCOURS, pas de celle-ci.')

    await scan('r-2')
    expect(screen.getByText('Le chauffeur l’a déchargé : Bon état.')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('confirm-condition-damaged'))
    await fireEvent.press(screen.getByTestId('confirm-save'))
    expect(screen.getByTestId('confirm-error')).toHaveTextContent('Précisez le motif : il est obligatoire pour « Endommagé ».')
    await fireEvent.changeText(screen.getByTestId('confirm-reason'), 'Coin enfoncé')
    await fireEvent.changeText(screen.getByTestId('confirm-location'), 'loc-a01')
    await fireEvent.press(screen.getByTestId('confirm-save'))

    expect(await screen.findByTestId('return-pending-R-2')).toHaveTextContent('Confirmation « Endommagé » en attente d’envoi')
    expect(screen.getByTestId('return-group-toConfirm')).toHaveTextContent('À confirmer (3)')
    expect(screen.getByTestId('return-line-R-2')).toBeOnTheScreen()
    expect(screen.queryByTestId('confirm-R-2')).toBeNull()
    const [confirm] = await f.outbox.nextBatch(5)
    expect(confirm).toMatchObject({ type: 'depot.return.confirm', payload: { servicePackageId: 'OSP52', condition: 'damaged', reason: 'Coin enfoncé', locationCode: 'A-01' } })

    await fireEvent.press(screen.getByTestId('return-close-open'))
    expect(within(screen.getByTestId('close-missing')).getByText('2 colis attendus non confirmés :')).toBeOnTheScreen()
    expect(within(screen.getByTestId('close-missing')).getByText('R-3')).toBeOnTheScreen()
    expect(within(screen.getByTestId('close-mismatch')).getByText('R-2')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('close-submit'))
    expect(screen.getByTestId('close-error')).toHaveTextContent('Des colis attendus ne sont pas confirmés : retrouvez-les, ou précisez le motif.')

    await fireEvent.changeText(screen.getByTestId('close-reason'), 'R-1 et R-3 introuvables')
    await fireEvent.press(screen.getByTestId('close-submit'))

    expect(await screen.findByTestId('return-step')).toHaveTextContent('Clôture en attente d’envoi')
    expect(screen.queryByTestId('return-close-open')).toBeNull()
    expect(screen.queryByTestId('scan-field')).toBeNull()
    const close = (await f.outbox.forTarget(undefined, { type: 'tour', id: 'T5' }, ['pending'])).find((operation) => operation.type === 'depot.return.close')!
    expect(close.payload).toEqual({ tourId: 'T5', reason: 'R-1 et R-3 introuvables' })
    expect(await f.outbox.dependenciesOf(close.operationId)).toEqual([confirm.operationId])
  })

  it('refuse la clôture tant que le chauffeur n’a pas déclaré la fin du déchargement', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><ReturnDetailScreen tourId="T6" /></AppProvider>)

    expect(await screen.findByTestId('return-driver-step')).toHaveTextContent('Déchargement en cours')
    expect(screen.queryByTestId('return-close-open')).toBeNull()
    expect(screen.getByTestId('return-close-unavailable')).toBeOnTheScreen()
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('dit qu’un retour absent de l’appareil est introuvable', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><ReturnDetailScreen tourId="NOPE" /></AppProvider>)

    expect(await screen.findByTestId('return-not-found')).toHaveTextContent('Retour introuvable sur l’appareil (clôturé, ou pas encore synchronisé) : synchronisez.')
  })
})
