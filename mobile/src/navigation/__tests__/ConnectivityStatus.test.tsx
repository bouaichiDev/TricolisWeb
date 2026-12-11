import { useNetInfo } from '@react-native-community/netinfo'
import { act, fireEvent, render, screen } from '@testing-library/react-native'

import type { SyncReport } from '@/offline/syncEngine'
import { SyncRunner } from '@/sync/syncRunner'

import { ConnectivityStatus } from '../ConnectivityStatus'

const mockPush = jest.fn()
let mockRunner: SyncRunner

jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('@/runtime/AppProvider', () => {
  const { useSyncExternalStore } = jest.requireActual('react')

  return {
    useSync: () => ({
      runner: mockRunner,
      snapshot: useSyncExternalStore((listener: () => void) => mockRunner.subscribe(listener), () => mockRunner.snapshot),
    }),
  }
})

const WIFI = { type: 'wifi', isConnected: true, details: {} }
const LTE = { type: 'cellular', isConnected: true, details: { cellularGeneration: '4g' } }
const NO_GENERATION = { type: 'cellular', isConnected: true, details: { cellularGeneration: null } }
const OFFLINE = { type: 'none', isConnected: false, details: null }

const result = (error: SyncReport['error'] = null): SyncReport => ({ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error })

/** Un vrai `SyncRunner` : seul le serveur est simulé, et c'est sa réponse que l'indicateur doit refléter. */
function setup(answers: SyncReport['error'][], pending = 0) {
  const calls = { run: 0 }
  const counts = { pending, accepted: 0, rejected: 0, conflict: 0, resolved: 0 }
  mockRunner = new SyncRunner({
    engine: { run: async () => { calls.run += 1; return result(answers.shift() ?? null) } },
    outbox: { counts: async () => counts, journal: async () => [], resolve: async () => undefined },
    onSessionEnd: () => undefined,
    schedule: () => () => undefined,
  } as unknown as ConstructorParameters<typeof SyncRunner>[0])
  return { calls, counts }
}

function network(state: object) {
  jest.mocked(useNetInfo).mockReturnValue(state as ReturnType<typeof useNetInfo>)
}

const indicator = () => screen.getByTestId('connectivity-indicator')
const label = () => indicator().props.accessibilityLabel as string

describe('indicateur de connexion', () => {
  beforeEach(() => mockPush.mockClear())

  it('suit Wi-Fi → 4G → hors ligne → reconnexion, sans prendre le réseau pour le serveur', async () => {
    setup([null, null, 'network', null])
    network(WIFI)
    await render(<ConnectivityStatus />)
    await act(async () => { await mockRunner.sync() })
    expect(indicator()).toHaveTextContent('Wi-Fi')
    expect(label()).toContain('Serveur : Joignable')

    network(LTE)
    await screen.rerender(<ConnectivityStatus />)
    await act(async () => { await mockRunner.sync() })
    expect(indicator()).toHaveTextContent('4G')
    expect(label()).toContain('Réseau : 4G / LTE')
    expect(label()).toContain('Serveur : Joignable')

    network(OFFLINE)
    await screen.rerender(<ConnectivityStatus />)
    expect(indicator()).toHaveTextContent('Hors ligne')
    expect(label()).toContain('Serveur : Pas de réseau')

    // Le réseau revient, mais le premier passage échoue encore : le Wi-Fi seul ne suffit pas à le dire joignable.
    network(WIFI)
    await screen.rerender(<ConnectivityStatus />)
    await act(async () => { await mockRunner.sync() })
    expect(indicator()).toHaveTextContent('Wi-Fi')
    expect(label()).toContain('Serveur : Injoignable')

    await act(async () => { await mockRunner.sync() })
    expect(label()).toContain('Serveur : Joignable')
  })

  it('n’affiche jamais 4G ni 5G quand le système ne donne pas la génération', async () => {
    setup([null])
    network(NO_GENERATION)
    await render(<ConnectivityStatus />)

    expect(indicator()).toHaveTextContent(/^Mobile/)
  })

  it('Internet fonctionne mais l’API Laravel est indisponible : dit injoignable, garde les opérations en attente', async () => {
    setup(['network'], 3)
    network(WIFI)
    await render(<ConnectivityStatus />)
    await act(async () => { await mockRunner.sync() })

    expect(indicator()).toHaveTextContent('Wi-Fi')
    expect(label()).toContain('Serveur : Injoignable')
    expect(label()).toContain('Synchronisation : En attente, 3 en attente')

    await fireEvent.press(indicator())
    expect(screen.getByTestId('connectivity-network')).toHaveTextContent('RéseauWi-Fi')
    expect(screen.getByTestId('connectivity-server')).toHaveTextContent(/Serveur TricolisInjoignable/)
    expect(screen.getByTestId('connectivity-pending')).toHaveTextContent('Opérations en attente3')
    expect(screen.getByTestId('connectivity-last-sync')).toHaveTextContent('Dernière synchronisationJamais')
    expect(screen.getByTestId('connectivity-advice')).toHaveTextContent(/le serveur ne répond pas/)
  })

  it('une panne 5xx du serveur se dit, distincte d’un serveur injoignable', async () => {
    setup(['server'])
    network(LTE)
    await render(<ConnectivityStatus />)
    await act(async () => { await mockRunner.sync() })

    expect(label()).toContain('Serveur : Répond avec une erreur')
    expect(label()).toContain('Synchronisation : Erreur')
  })

  it('« Synchroniser maintenant » relance un passage ; le détail mène à la synchronisation', async () => {
    const { calls } = setup([null, null])
    network(WIFI)
    await render(<ConnectivityStatus />)
    await act(async () => { await mockRunner.sync() })
    await fireEvent.press(indicator())
    const before = calls.run

    await act(async () => { await fireEvent.press(screen.getByTestId('connectivity-panel-confirm')) })
    expect(calls.run).toBe(before + 1)

    await fireEvent.press(screen.getByTestId('connectivity-details'))
    expect(mockPush).toHaveBeenCalledWith('/sync')
    expect(screen.queryByTestId('connectivity-network')).toBeNull()
  })

  it('n’interroge pas le serveur tant qu’on ne touche à rien, et rouvrir tout de suite ne redemande rien', async () => {
    const { calls } = setup([null])
    network(WIFI)
    await render(<ConnectivityStatus />)
    expect(calls.run).toBe(0)

    await act(async () => { await mockRunner.sync() })
    await fireEvent.press(indicator())
    expect(calls.run).toBe(1)
  })

  it('à l’ouverture sans réponse récente, il en demande une ; hors ligne, jamais', async () => {
    const { calls } = setup([null])
    network(WIFI)
    await render(<ConnectivityStatus />)
    await act(async () => { await fireEvent.press(indicator()) })
    expect(calls.run).toBe(1)
    await screen.unmount()

    const offline = setup([])
    network(OFFLINE)
    await render(<ConnectivityStatus />)
    await act(async () => { await fireEvent.press(indicator()) })
    expect(offline.calls.run).toBe(0)
  })
})
