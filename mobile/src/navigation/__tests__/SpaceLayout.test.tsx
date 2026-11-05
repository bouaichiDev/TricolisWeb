import { act, fireEvent, screen } from '@testing-library/react-native'
import { Slot, useSegments } from 'expo-router'
import { renderRouter } from 'expo-router/testing-library'
import { Keyboard, Text } from 'react-native'

import { AppProvider } from '@/runtime/AppProvider'
import { targetFor } from '@/runtime/SessionGate'
import { fakeServices, profile } from '@/testing/fakeServices'

import { SpaceLayout } from '../SpaceLayout'

/** Un vrai routeur en mémoire : pile, chemins et retour réels. Le rendu natif, lui, se regarde sur l'appareil. */
function Page({ name }: { name: string }) {
  const segments = useSegments()
  return <Text testID="page">{`${name}|${segments[0]}`}</Text>
}

function page(name: string) {
  return function Route() {
    return <Page name={name} />
  }
}

async function renderSpace(space: 'driver' | 'depot', permissions: string[], initialUrl: string, patch: Parameters<typeof fakeServices>[0] = {}) {
  const fake = fakeServices({ outcomes: [{ kind: 'ok', token: 't', profile: profile({ spaces: [space], permissions, driver: space === 'driver' ? { id: 'D', name: 'Ali', code: null } : null }) }], ...patch })
  await act(() => fake.session.login({ email: 'a@test', password: 'password' }))
  const Root = () => <AppProvider services={fake.services}><Slot /></AppProvider>
  await renderRouter({
    _layout: Root,
    'driver/_layout': () => <SpaceLayout space="driver" />,
    'driver/index': page('accueil'),
    'driver/tours/index': page('tournees'),
    'driver/tours/[id]': page('tournee'),
    'driver/scan': page('scanner'),
    'driver/activity': page('activite'),
    'driver/profile': page('profil'),
    'depot/_layout': () => <SpaceLayout space="depot" />,
    'depot/index': page('accueil-depot'),
    'depot/receptions/index': page('receptions'),
    'depot/scan': page('scanner-depot'),
    'depot/tours/index': page('preparation'),
    'depot/packages/index': page('stock'),
    sync: page('sync'),
  }, { initialUrl })
  return fake
}

const shown = () => screen.getByTestId('page').props.children as string

describe('barre basse et pile', () => {
  it('visible à l’accueil, absente d’un écran enfant, et les chemins restent les mêmes', async () => {
    await renderSpace('driver', [], '/driver')

    expect(screen).toHavePathname('/driver')
    expect(shown()).toBe('accueil|driver')
    expect(screen.getByTestId('bottom-navigation')).toBeTruthy()
    expect(screen.getByTestId('tab-home')).toBeSelected()

    await act(async () => { const { router } = jest.requireActual('expo-router'); router.push('/driver/tours/T1') })

    expect(screen).toHavePathname('/driver/tours/T1')
    expect(screen.queryByTestId('bottom-navigation')).toBeNull()
  })

  it('un onglet s’empile sur l’accueil, et Retour y ramène', async () => {
    await renderSpace('driver', [], '/driver')

    await fireEvent.press(screen.getByTestId('tab-tours'))
    expect(screen).toHavePathname('/driver/tours')
    expect(screen.getByTestId('tab-tours')).toBeSelected()

    await act(async () => { const { router } = jest.requireActual('expo-router'); router.back() })
    expect(screen).toHavePathname('/driver')
  })

  it('d’un onglet à l’autre, Retour ramène à l’accueil, sans empiler', async () => {
    await renderSpace('driver', [], '/driver')

    await fireEvent.press(screen.getByTestId('tab-tours'))
    await fireEvent.press(screen.getByTestId('tab-activity'))
    expect(screen).toHavePathname('/driver/activity')
    await fireEvent.press(screen.getByTestId('tab-profile'))
    expect(screen).toHavePathname('/driver/profile')

    await act(async () => { const { router } = jest.requireActual('expo-router'); router.back() })
    expect(screen).toHavePathname('/driver')
  })

  it('du scanner, Retour ramène à l’onglet d’où l’on vient', async () => {
    await renderSpace('driver', [], '/driver')

    await fireEvent.press(screen.getByTestId('tab-tours'))
    await fireEvent.press(screen.getByTestId('tab-scan'))
    expect(screen).toHavePathname('/driver/scan')

    await act(async () => { const { router } = jest.requireActual('expo-router'); router.back() })
    expect(screen).toHavePathname('/driver/tours')
  })

  it('toucher l’accueil revient à l’accueil déjà ouvert', async () => {
    await renderSpace('driver', [], '/driver')

    await fireEvent.press(screen.getByTestId('tab-tours'))
    await fireEvent.press(screen.getByTestId('tab-home'))

    expect(screen).toHavePathname('/driver')
    expect(jest.requireActual('expo-router').router.canGoBack()).toBe(false)
  })

  it('dépôt : pas de préparation sans la permission', async () => {
    await renderSpace('depot', ['receptions.view'], '/depot')

    expect(screen.queryByTestId('tab-preparation')).toBeNull()
    expect(screen.getByTestId('tab-stock')).toBeTruthy()
  })

  it('dépôt : sans `receptions.view`, ni réceptions ni stock : leur flux n’est pas servi', async () => {
    await renderSpace('depot', [], '/depot')

    expect(screen.queryByTestId('tab-receptions')).toBeNull()
    expect(screen.queryByTestId('tab-stock')).toBeNull()
    expect(screen.getByTestId('tab-scan')).toBeTruthy()
  })

  it('dépôt : avec la permission, l’onglet mène à la préparation existante', async () => {
    await renderSpace('depot', ['tours.prepare'], '/depot')

    await fireEvent.press(screen.getByTestId('tab-preparation'))

    expect(screen).toHavePathname('/depot/tours')
  })

  it('le clavier ouvert efface la barre, et elle revient', async () => {
    const listeners = new Map<string, () => void>()
    const spy = jest.spyOn(Keyboard, 'addListener').mockImplementation(((event: string, listener: () => void) => {
      listeners.set(event, listener)
      return { remove: jest.fn() }
    }) as never)
    await renderSpace('driver', [], '/driver')

    await act(async () => (listeners.get('keyboardDidShow') ?? listeners.get('keyboardWillShow'))?.())
    expect(screen.queryByTestId('bottom-navigation')).toBeNull()

    await act(async () => (listeners.get('keyboardDidHide') ?? listeners.get('keyboardWillHide'))?.())
    expect(screen.getByTestId('bottom-navigation')).toBeTruthy()
    spy.mockRestore()
  })

  it('la pastille du profil compte ce qui est à traiter', async () => {
    await renderSpace('driver', [], '/driver', { counts: { conflict: 1, rejected: 1 } })

    await act(async () => { await Promise.resolve() })

    expect(await screen.findByTestId('tab-profile-badge')).toHaveTextContent('2')
  })
})

describe('garde de session', () => {
  it('les nouveaux écrans restent sous leur espace : la garde ne les renvoie pas', () => {
    const driver = { status: 'signedIn' as const, profile: profile({ spaces: ['driver'] }) }
    expect(targetFor(driver, 'driver')).toBeNull()
  })
})
