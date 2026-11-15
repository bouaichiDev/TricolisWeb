import { fireEvent, render, screen } from '@testing-library/react-native'

import { type DepotStats, DepotStatsStore } from '@/depot/dashboard/stats'
import { AppProvider } from '@/runtime/AppProvider'
import { depotReturnsDb } from '@/testing/depotReturnsDb'
import { fakeServices, profile } from '@/testing/fakeServices'
import { receptionDb } from '@/testing/receptionDb'
import { toursDb } from '@/testing/toursDb'

import { DepotDashboard } from '../DepotDashboard'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn() }) }))

const STATS: DepotStats = {
  depotId: 'D1', period: { kind: 'today', from: '', to: '' }, computedAt: '2026-11-15T17:40:00Z',
  receptions: { expectedPackages: 12, packagesToCheck: 3, waiting: 2, inProgress: 1, finished: 4, withGaps: 1, late: 1, receivedPackages: 20, refusedPackages: 1, missingPackages: 2, refusedInOpenReceptions: 1 },
  storage: { packagesInStock: 40, packagesUnplaced: 5, packagesPlaced: 35, pallets: 6, palletsUnplaced: 2 },
  preparation: { packagesToPrepare: 9, packagesPrepared: 14, packagesMissing: 1, toursInPreparation: 2, finishedComplete: 1, finishedWithRemaining: 1 },
  shipping: { loadingWaiting: 1, loadingInProgress: 1, loadingDone: 0, departures: 3, exitsToday: 4 },
  issues: { anomalies: 2, claims: 1 },
  alerts: [{ code: 'late_receptions', count: 1, target: 'receptions' }, { code: 'unplaced_packages', count: 5, target: 'store' }, { code: 'open_claims', count: 1, target: null }],
}
const AGENT = ['mobile.depot.access', 'receptions.view', 'receptions.check', 'packages.store', 'pallets.manage', 'tours.prepare']

async function dashboard(online: boolean, permissions = AGENT) {
  const saved = new Map<string, unknown>([['depot-stats:D1:today', STATS]])
  const depotStats = new DepotStatsStore({ get: async <T,>(key: string) => (saved.get(key) as T) ?? null, set: async () => undefined }, async () => {
    if (!online) throw new Error('Réseau indisponible')
    return STATS
  })
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't', profile: profile({ permissions, depots: [{ id: 'D1', name: 'Paris Nord', code: 'PAR' }] }) }],
    receptions: await receptionDb(), tours: await toursDb(), depotReturns: await depotReturnsDb(), depotStats,
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })
  await render(<AppProvider services={fake.services}><DepotDashboard /></AppProvider>)
  await screen.findByTestId('kpi-to-check')
}

describe('tableau de bord du dépôt, chiffres du serveur', () => {
  beforeEach(() => mockPush.mockClear())

  it('montre les quatre chiffres prioritaires, leur heure de calcul, et les alertes qui mènent à leur écran', async () => {
    await dashboard(true)

    expect(screen.getByTestId('kpi-to-check')).toHaveTextContent('3À contrôler12 colis attendus')
    expect(screen.getByTestId('kpi-unplaced')).toHaveTextContent('5Sans emplacement2 palettes à placer')
    expect(screen.getByTestId('kpi-loading')).toHaveTextContent('2À charger4 sorties prévues aujourd’hui')
    expect(await screen.findByText(/^Calculé à /)).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('alert-unplaced_packages'))
    expect(mockPush).toHaveBeenCalledWith('/depot/store?depot=D1')
    expect(screen.getByTestId('alert-open_claims')).toHaveTextContent('1 réclamation ouverte, à suivre au back-office')
  })

  it('hors ligne, montre le dernier tableau daté, jamais comme en direct', async () => {
    await dashboard(false)

    expect(await screen.findByText(/^Hors ligne : chiffres calculés le /)).toBeOnTheScreen()
    expect(screen.queryByText(/^Calculé à /)).toBeNull()
  })

  it('ne propose que les raccourcis permis, et déplie le détail d’un domaine', async () => {
    await dashboard(true, ['mobile.depot.access', 'receptions.view', 'receptions.check'])

    expect(screen.getByTestId('quick-receive')).toBeOnTheScreen()
    expect(screen.queryByTestId('quick-pallet')).toBeNull()
    expect(screen.queryByTestId('quick-prepare')).toBeNull()
    await fireEvent.press(screen.getByTestId('section-Réceptions'))
    expect(screen.getByText('Colis restant à contrôler')).toBeOnTheScreen()
  })
})
