import type { ReactElement } from 'react'
import { act, fireEvent, render, screen } from '@testing-library/react-native'

import type { Profile } from '@/auth/types'
import { AppProvider } from '@/runtime/AppProvider'
import { fakeServices, profile } from '@/testing/fakeServices'

import { DepotScanScreen } from '../depot/DepotScanScreen'
import { DriverScanScreen } from '../driver/DriverScanScreen'
import { ProfileScreen } from '../ProfileScreen'

const mockPush = jest.fn()
const mockReplace = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: mockReplace }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true }, jest.fn()] }))

const signedIn = (served: Profile, options: Parameters<typeof fakeServices>[0] = {}) => fakeServices({ outcomes: [{ kind: 'ok', token: 't', profile: served }], ...options })
const driverProfile = (patch: Partial<Profile> = {}) => profile({ spaces: ['driver'], driver: { id: 'D', name: 'Ali Conduite', code: null }, ...patch })

async function open(fake: ReturnType<typeof fakeServices>, screenElement: ReactElement) {
  await act(() => fake.session.login({ email: 'a@test', password: 'password' }))
  await render(<AppProvider services={fake.services}>{screenElement}</AppProvider>)
}

beforeEach(() => {
  mockPush.mockClear()
  mockReplace.mockClear()
})

describe('profil', () => {
  it('montre identité, organisation et chauffeur', async () => {
    await open(signedIn(driverProfile()), <ProfileScreen space="driver" />)

    expect(screen.getByTestId('profile-identity')).toHaveTextContent('Sara Agentsara@test')
    expect(screen.getByTestId('profile-organization')).toHaveTextContent('Tricolis DémoOrganisation')
    expect(screen.getByTestId('profile-driver')).toHaveTextContent('Ali ConduiteChauffeur')
  })

  it('sans nom : l’adresse seule, et une donnée absente ne s’affiche pas', async () => {
    const fake = signedIn(driverProfile({ user: { id: 'U', firstName: null, lastName: null, email: 'a@test' }, organization: { id: 'O', name: null }, driver: null }))
    await open(fake, <ProfileScreen space="driver" />)

    expect(screen.getByTestId('profile-identity')).toHaveTextContent(/^a@test$/)
    expect(screen.queryByTestId('profile-organization')).toBeNull()
    expect(screen.queryByTestId('profile-driver')).toBeNull()
  })

  it('l’espace à changer n’apparaît que si le compte l’a', async () => {
    await open(signedIn(driverProfile()), <ProfileScreen space="driver" />)
    expect(screen.queryByTestId('switch-space')).toBeNull()
  })

  it('change d’espace par le chemin existant', async () => {
    await open(signedIn(driverProfile({ spaces: ['driver', 'depot'] })), <ProfileScreen space="driver" />)

    await fireEvent.press(screen.getByTestId('switch-space'))

    expect(mockReplace).toHaveBeenCalledWith('/depot')
  })

  it('mène à la synchronisation et à « À traiter », avec le compte', async () => {
    const fake = signedIn(driverProfile(), { counts: { conflict: 2, pending: 1 } })
    await open(fake, <ProfileScreen space="driver" />)
    await act(() => fake.services.runner.refresh())

    expect(screen.getByTestId('profile-issues')).toHaveTextContent('À traiter2')
    expect(screen.getByTestId('profile-sync')).toHaveTextContent(/^1 opération en attente sur l’appareil/)

    await fireEvent.press(screen.getByTestId('profile-sync'))
    await fireEvent.press(screen.getByTestId('profile-issues'))
    expect(mockPush.mock.calls).toEqual([['/sync'], ['/issues']])
  })

  it('se déconnecte', async () => {
    const fake = signedIn(driverProfile())
    await open(fake, <ProfileScreen space="driver" />)

    await fireEvent.press(screen.getByTestId('logout'))

    expect(fake.session.current.status).toBe('signedOut')
  })
})

describe('scanner provisoire du chauffeur', () => {
  it('lit un code, le montre, et mène aux tournées sans rien écrire', async () => {
    const fake = signedIn(driverProfile())
    await open(fake, <DriverScanScreen />)
    expect(screen.getByTestId('scan-empty')).toBeOnTheScreen()

    await fireEvent.changeText(screen.getByTestId('scan-field'), ' B-1 ')
    await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')

    expect(screen.getByTestId('scan-feedback')).toHaveTextContent('Code luB-1Ouvrez la tournée concernée pour traiter ce colis.')
    await fireEvent.press(screen.getByTestId('scan-open-tours'))
    expect(mockPush).toHaveBeenCalledWith('/driver/tours')
    expect(fake.services.runner.snapshot.counts.pending).toBe(0)
  })
})

describe('scanner provisoire du dépôt', () => {
  const stock = (found: { id: string }[]) => ({ repository: { findPackages: jest.fn(async () => found) } })

  async function scan(found: { id: string }[]) {
    const fake = signedIn(profile())
    Object.assign(fake.services, { stock: stock(found) })
    await open(fake, <DepotScanScreen />)
    await fireEvent.changeText(screen.getByTestId('scan-field'), 'B-1')
    await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
    await act(async () => { await Promise.resolve() })
  }

  it('un colis du dépôt ouvre sa fiche', async () => {
    await scan([{ id: 'P1' }])
    expect(mockPush).toHaveBeenCalledWith('/depot/packages/P1?depot=DEP1')
  })

  it('un code inconnu le dit, sans changer d’écran', async () => {
    await scan([])
    expect(screen.getByTestId('scan-feedback')).toHaveTextContent('Colis introuvableLe colis B-1 n’est pas dans ce dépôt.')
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('un code ambigu le dit', async () => {
    await scan([{ id: 'P1' }, { id: 'P2' }])
    expect(screen.getByTestId('scan-feedback')).toHaveTextContent('Code ambiguPlusieurs colis portent le code B-1 : ouvrez le stock pour choisir le bon.')
    expect(mockPush).not.toHaveBeenCalled()
  })

  it('sans dépôt : le dit au lieu d’un champ qui ne peut rien', async () => {
    await open(signedIn(profile({ depots: [] })), <DepotScanScreen />)

    expect(screen.getByTestId('scan-no-depot')).toBeOnTheScreen()
    expect(screen.queryByTestId('scan-field')).toBeNull()
  })
})
