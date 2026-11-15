import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import { AppProvider } from '@/runtime/AppProvider'
import { depotReturnsDb } from '@/testing/depotReturnsDb'
import { fakeServices, profile } from '@/testing/fakeServices'
import { receptionDb } from '@/testing/receptionDb'
import { toursDb } from '@/testing/toursDb'

import { DepotDashboard } from '../DepotDashboard'

const mockPush = jest.fn()
const mockReplace = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: mockReplace }) }))

const AGENT = ['mobile.depot.access', 'receptions.view', 'receptions.check', 'packages.store', 'tours.prepare', 'tours.receive_returns']

async function dashboard(permissions: string[], patch: Parameters<typeof fakeServices>[0] = {}, spaces: ('depot' | 'driver')[] = ['depot']) {
  const receptions = await receptionDb()
  const tours = await toursDb()
  const depotReturns = await depotReturnsDb()
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't', profile: profile({ permissions, spaces, depots: [{ id: 'D1', name: 'Paris Nord', code: 'PAR' }] }) }],
    receptions, tours, depotReturns, ...patch,
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })
  await render(<AppProvider services={fake.services}><DepotDashboard /></AppProvider>)
  await screen.findByTestId('open-sync')
  return { ...fake, receptions, tours, depotReturns }
}

describe('tableau de bord du dépôt', () => {
  beforeEach(() => { mockPush.mockClear(); mockReplace.mockClear() })

  it('dit qui, où, et ce qui attend, à partir de ce qui est sur l’appareil', async () => {
    await dashboard(AGENT)

    expect(screen.getByText('Bonjour Sara Agent')).toBeOnTheScreen()
    expect(screen.getByText('Paris Nord, Tricolis Démo')).toBeOnTheScreen()
    await waitFor(() => expect(screen.getByTestId('open-receptions')).toHaveTextContent('2Réceptions en cours3 colis à constater'))
    expect(screen.getByTestId('open-tours')).toHaveTextContent('2Tournées à préparer4 colis restants')
    expect(screen.getByTestId('open-returns')).toHaveTextContent('2Retours à confirmer4 colis à confirmer')
    expect(screen.getByTestId('anomaly-returns')).toHaveTextContent('1 écart sur les retours')
  })

  it('chaque accès mène à son écran', async () => {
    await dashboard(AGENT)

    await fireEvent.press(screen.getByTestId('open-receptions'))
    await fireEvent.press(screen.getByTestId('quick-search'))
    await fireEvent.press(screen.getByTestId('open-tours'))
    await fireEvent.press(screen.getByTestId('open-returns'))
    await fireEvent.press(screen.getByTestId('quick-place'))
    await fireEvent.press(screen.getByTestId('open-sync'))

    expect(mockPush.mock.calls.map(([href]) => href)).toEqual(['/depot/receptions', '/depot/packages', '/depot/tours', '/depot/returns', '/depot/store?depot=D1', '/sync'])
  })

  it('n’affiche ni compteur ni accès à ce que le compte n’ouvre pas', async () => {
    await dashboard(['mobile.depot.access'])

    for (const id of ['open-receptions', 'quick-search', 'open-tours', 'open-returns', 'quick-place']) expect(screen.queryByTestId(id)).toBeNull()
    expect(screen.getByTestId('logout')).toBeOnTheScreen()
  })

  it('sans `receptions.view`, les tournées et les retours restent : leur flux est servi', async () => {
    await dashboard(['tours.prepare', 'tours.receive_returns', 'packages.store'])

    expect(screen.queryByTestId('open-receptions')).toBeNull()
    expect(screen.queryByTestId('quick-search')).toBeNull()
    expect(screen.queryByTestId('quick-place')).toBeNull()
    expect(screen.getByTestId('open-tours')).toBeOnTheScreen()
    expect(screen.getByTestId('open-returns')).toBeOnTheScreen()
  })

  it('une lecture en panne n’invente aucun nombre : le compteur reste sans valeur, le reste s’affiche', async () => {
    await dashboard(AGENT, { receptions: { get repository(): never { throw new Error('base occupée') }, get commands(): never { throw new Error('base occupée') }, get claims(): never { throw new Error('base occupée') } } })

    await waitFor(() => expect(screen.getByTestId('open-tours')).toHaveTextContent('2Tournées à préparer4 colis restants'))
    expect(screen.getByTestId('open-receptions')).toHaveTextContent('–Réceptions en cours')
  })

  it('une opération en attente ne se dit pas confirmée', async () => {
    await dashboard(AGENT, { counts: { pending: 3 } })

    expect(await screen.findByText('3 opérations en attente sur l’appareil')).toBeOnTheScreen()
  })

  it('ce qui est à traiter se voit, et y mène', async () => {
    await dashboard(AGENT, { counts: { conflict: 1 }, stuck: 1 })

    await fireEvent.press(await screen.findByTestId('home-open-issues'))
    expect(mockPush).toHaveBeenCalledWith('/issues')
  })

  it('déconnexion à portée, et passage à la tournée pour qui a les deux espaces', async () => {
    const fake = await dashboard(AGENT, {}, ['depot', 'driver'])

    await fireEvent.press(screen.getByTestId('switch-space'))
    expect(mockReplace).toHaveBeenCalledWith('/driver')

    await fireEvent.press(screen.getByTestId('logout'))
    await waitFor(() => expect(fake.session.current.status).toBe('signedOut'))
  })

  it('mise à jour exigée : le dit', async () => {
    await dashboard(AGENT, { reports: [{ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: 'upgrade' }] })

    expect(await screen.findByTestId('upgrade-required')).toBeOnTheScreen()
  })
})
