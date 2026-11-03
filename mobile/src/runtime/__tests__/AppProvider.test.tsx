import { act, render, screen } from '@testing-library/react-native'
import { AppState } from 'react-native'

import { HomeScreen } from '@/screens/HomeScreen'
import { fakeServices, profile } from '@/testing/fakeServices'

import { AppProvider } from '../AppProvider'

const mockDefine = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }))
jest.mock('expo-task-manager', () => ({ defineTask: (...args: unknown[]) => mockDefine(...args) }))
const mockRegister = jest.fn()
const mockStatus = jest.fn(async () => 2)
jest.mock('expo-background-task', () => ({
  getStatusAsync: () => mockStatus(),
  registerTaskAsync: (...args: unknown[]) => mockRegister(...args),
  BackgroundTaskStatus: { Restricted: 1, Available: 2 },
  BackgroundTaskResult: { Success: 1, Failed: 2 },
}))
const mockServices = jest.fn()
jest.mock('../services', () => ({ appServices: () => mockServices() }))

const signedIn = () => fakeServices({ outcomes: [{ kind: 'ok', token: 't1', profile: profile() }] })

describe('au retour de l’application', () => {
  it('relit le profil, relance un passage et remet la minuterie ; en arrière-plan, la coupe', async () => {
    const fake = signedIn()
    await fake.session.login({ email: 'sara@test', password: 'password' })
    const refresh = jest.spyOn(fake.session, 'refresh')
    const foreground = jest.spyOn(fake.runner, 'setForeground')
    await render(<AppProvider services={fake.services}><></></AppProvider>)
    const before = fake.syncCalls.length
    const change = jest.mocked(AppState.addEventListener).mock.calls.at(-1)![1] as (state: string) => void

    await act(async () => { change('background') })
    expect(foreground).toHaveBeenLastCalledWith(false)
    expect(refresh).not.toHaveBeenCalled()

    await act(async () => { change('active') })
    expect(foreground).toHaveBeenLastCalledWith(true)
    expect(refresh).toHaveBeenCalledTimes(1)
    expect(fake.syncCalls.length).toBeGreaterThan(before)
  })
})

describe('application trop ancienne', () => {
  it('l’accueil le dit, sans attendre qu’on ouvre la synchronisation', async () => {
    const fake = fakeServices({
      outcomes: [{ kind: 'ok', token: 't1', profile: profile() }],
      reports: [{ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: 'upgrade' }],
    })
    await fake.session.login({ email: 'sara@test', password: 'password' })
    await render(<AppProvider services={fake.services}><HomeScreen space="depot" /></AppProvider>)

    expect(await screen.findByTestId('upgrade-required')).toHaveTextContent(/^Cette version de l’application n’est plus acceptée/)
  })
})

describe('tâche de fond', () => {
  const load = () => jest.requireActual<typeof import('../backgroundTask')>('../backgroundTask')

  beforeEach(() => {
    jest.resetModules()
    jest.clearAllMocks()
  })

  it('se définit au chargement du module et ne s’enregistre que si le système l’accepte', async () => {
    const { registerBackgroundSync } = load()
    expect(mockDefine.mock.calls[0][0]).toBe('tricolis-sync')

    await registerBackgroundSync()
    expect(mockRegister).toHaveBeenCalledWith('tricolis-sync', { minimumInterval: 30 })

    mockRegister.mockClear()
    mockStatus.mockResolvedValueOnce(1)
    await registerBackgroundSync()
    expect(mockRegister).not.toHaveBeenCalled()
  })

  it('un système qui refuse n’empêche rien', async () => {
    const { registerBackgroundSync } = load()
    mockRegister.mockRejectedValueOnce(new Error('refusé'))

    await expect(registerBackgroundSync()).resolves.toBeUndefined()
  })

  it('rend un échec au système sans jamais lever', async () => {
    load()
    const task = mockDefine.mock.calls[0][1] as () => Promise<number>
    mockServices.mockRejectedValueOnce(new Error('base'))

    await expect(task()).resolves.toBe(2)
  })
})
