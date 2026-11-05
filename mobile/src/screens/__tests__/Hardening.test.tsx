import { act, fireEvent, render, screen } from '@testing-library/react-native'
import { Text } from 'react-native'

import { DiskFull, MediaKeyLost, MediaTooLarge } from '@/offline/mediaErrors'
import { AppProvider } from '@/runtime/AppProvider'
import { BootGate } from '@/runtime/BootGate'
import { targetFor } from '@/runtime/SessionGate'
import { storePhoto } from '@/runtime/photos'
import { storageMessage } from '@/runtime/storageMessage'
import { fakeServices, profile } from '@/testing/fakeServices'

import { PhotoCapture } from '../depot/PhotoCapture'
import { LoginScreen } from '../LoginScreen'
import { SyncScreen } from '../SyncScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }), router: { push: (...args: unknown[]) => mockPush(...args) } }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))
const mockTake = jest.fn()
jest.mock('expo-camera', () => ({
  CameraView: function CameraView({ ref }: { ref: { current: unknown } }) {
    ref.current = { takePictureAsync: () => mockTake() }
    return null
  },
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
}))

describe('connexion d’un autre compte quand des preuves ont été refusées', () => {
  const change = () => fakeServices({
    outcomes: [{ kind: 'ok', token: 't2', profile: profile({ user: { id: 'U2', firstName: 'Autre', lastName: null, email: 'autre@test' } }) }],
    cached: profile(), atRisk: { operations: 3, media: 2 },
  })

  async function login(fake: ReturnType<typeof fakeServices>) {
    await render(<AppProvider services={fake.services}><LoginScreen /></AppProvider>)
    await act(() => fake.session.login({ email: 'autre@test', password: 'password' }))
  }

  it('dit ce qui serait effacé et attend le choix', async () => {
    const fake = change()
    await login(fake)

    expect(screen.getByTestId('login-account-change')).toHaveTextContent('3 opérations refusées ou en conflit restent sur cet appareil, avec 2 photos ou signatures. Ouvrir ce compte les effacera définitivement.')
    expect(fake.resets).toEqual([])
    expect(fake.session.current.status).toBe('signedOut')
  })

  it('revenir garde tout', async () => {
    const fake = change()
    await login(fake)

    await fireEvent.press(screen.getByTestId('login-account-keep'))

    expect(fake.resets).toEqual([])
    expect(screen.queryByTestId('login-account-change')).toBeNull()
  })

  it('confirmer efface et ouvre le compte', async () => {
    const fake = change()
    await login(fake)

    await fireEvent.press(screen.getByTestId('login-account-confirm'))

    expect(fake.resets).toEqual([1])
    expect(fake.session.current.status).toBe('signedIn')
  })
})

describe('écran de synchronisation', () => {
  it('mène aux opérations à traiter, et montre le diagnostic sans donnée métier', async () => {
    mockPush.mockClear()
    const fake = fakeServices({
      counts: { conflict: 1, rejected: 2 },
      diagnostics: { read: async () => ({ passes: 12, durationMs: 34_000, bytesSent: 2048, bytesReceived: 3 * 1024 * 1024, failures: { network: 2 }, windowDays: 7, lastDurationMs: 1500, lastSuccessAt: '2026-11-01T08:00:00Z', lastFailure: 'network', queue: 4, issues: 3, mediaFiles: 5, mediaBytes: 4096, purgedOperations: 3, purgedFiles: 2 }) },
    })
    await render(<AppProvider services={fake.services}><SyncScreen /></AppProvider>)

    await fireEvent.press(await screen.findByTestId('diagnostics-toggle'))
    expect(await screen.findByText('12 passages, 34 s au total')).toBeOnTheScreen()
    expect(screen.getByText('Envoyé : 2 Ko, reçu : 3.0 Mo')).toBeOnTheScreen()
    expect(screen.getByText('Coupures : réseau : 2')).toBeOnTheScreen()
    expect(screen.getByText('En attente : 4, à traiter : 3')).toBeOnTheScreen()
    expect(screen.getByText('Fichiers sur l’appareil : 5 (4 Ko)')).toBeOnTheScreen()
    expect(screen.getByTestId('diagnostics-purged')).toHaveTextContent('Nettoyé sur l’appareil : 3 opérations envoyées, 2 fichiers')

    await fireEvent.press(screen.getByTestId('open-issues'))
    expect(mockPush).toHaveBeenCalledWith('/issues')
  })

  it('une application trop ancienne le dit clairement', async () => {
    const fake = fakeServices({ reports: [{ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: 'upgrade' }] })
    await render(<AppProvider services={fake.services}><SyncScreen /></AppProvider>)

    await fireEvent.press(screen.getByTestId('sync-now'))

    expect(screen.getByTestId('sync-error')).toHaveTextContent('Cette version de l’application n’est plus acceptée par le serveur : mettez-la à jour. Vos opérations restent sur l’appareil, rien n’est perdu.')
  })

  it('une clé perdue s’affiche, et se remplace seulement si l’agent le choisit', async () => {
    let lost = true
    let renewed = 0
    const fake = fakeServices({ mediaKeys: { lost: async () => lost, renew: async () => { renewed++; lost = false } } })
    await render(<AppProvider services={fake.services}><SyncScreen /></AppProvider>)

    expect(await screen.findByTestId('vault-key-lost')).toBeOnTheScreen()
    expect(renewed).toBe(0)

    await fireEvent.press(screen.getByTestId('vault-key-renew'))
    await act(async () => { await Promise.resolve() })

    expect(renewed).toBe(1)
    expect(screen.queryByTestId('vault-key-lost')).toBeNull()
  })
})

describe('disque plein', () => {
  it.each([
    ['disque plein', new DiskFull(), 'Plus assez de place sur l’appareil : rien n’a été enregistré. Libérez de l’espace (photos, applications), puis recommencez.'],
    ['écriture qui échoue sur le disque', new Error('ENOSPC: no space left on device'), 'Plus assez de place sur l’appareil : rien n’a été enregistré. Libérez de l’espace (photos, applications), puis recommencez.'],
    ['base pleine', new Error('database or disk is full'), 'Plus assez de place sur l’appareil : rien n’a été enregistré. Libérez de l’espace (photos, applications), puis recommencez.'],
    ['photo trop lourde', new MediaTooLarge(11), 'Ce fichier dépasse la limite de 10 Mo : reprenez la photo.'],
    ['clé perdue', new MediaKeyLost(), 'La clé de chiffrement des photos a disparu de cet appareil : ouvrez « Synchronisation » pour la remplacer.'],
    ['autre panne', new Error('?'), 'Enregistrement impossible sur l’appareil : recommencez. Si cela se répète, redémarrez l’application.'],
  ])('message : %s', (_label, error, message) => {
    expect(storageMessage(error)).toBe(message)
  })

  it('une photo impossible à écrire le dit, ne compte pas comme prise, l’écran reste ouvert', async () => {
    mockTake.mockResolvedValue({ uri: 'file:///camera/p.jpg' })
    jest.mocked(storePhoto).mockRejectedValue(new DiskFull())
    const onTaken = jest.fn()
    const onClose = jest.fn()
    await render(<PhotoCapture visible onTaken={onTaken} onClose={onClose} />)

    await fireEvent.press(screen.getByText('Prendre une photo'))

    expect(await screen.findByTestId('photo-error')).toHaveTextContent(/^Plus assez de place sur l’appareil/)
    expect(onTaken).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('démarrage', () => {
  it('une base qui ne s’ouvre pas montre une erreur et un bouton, pas un indicateur sans fin', async () => {
    let fail = true
    const create = jest.fn(async () => {
      if (fail) throw new Error('migration')
      return 'services'
    })
    const onReady = jest.fn()
    await render(<BootGate create={create} onReady={onReady}>{(value) => <Text>{value}</Text>}</BootGate>)

    expect(await screen.findByTestId('boot-error')).toBeOnTheScreen()
    expect(screen.queryByTestId('boot-loading')).toBeNull()

    fail = false
    await fireEvent.press(screen.getByTestId('boot-retry'))

    expect(await screen.findByText('services')).toBeOnTheScreen()
    expect(onReady).toHaveBeenCalledWith('services')
  })
})

describe('garde de session', () => {
  it('laisse ouvert l’écran « à traiter »', () => {
    expect(targetFor({ status: 'signedIn', profile: profile() }, 'issues')).toBeNull()
  })
})
