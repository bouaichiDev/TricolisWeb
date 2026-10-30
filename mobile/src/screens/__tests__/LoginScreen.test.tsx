import { act, fireEvent, render, screen } from '@testing-library/react-native'

import { AppProvider } from '@/runtime/AppProvider'
import { fakeServices, profile } from '@/testing/fakeServices'

import { LoginScreen } from '../LoginScreen'

function renderLogin(fake: ReturnType<typeof fakeServices>) {
  return render(<AppProvider services={fake.services}><LoginScreen /></AppProvider>)
}

describe('écran de connexion', () => {
  it('demande les deux champs avant d’appeler le serveur', async () => {
    const fake = fakeServices()
    await renderLogin(fake)

    await fireEvent.press(screen.getByTestId('login-submit'))

    expect(screen.getByText('Saisissez votre adresse e-mail et votre mot de passe.')).toBeOnTheScreen()
    expect(fake.logins).toHaveLength(0)
  })

  it('ouvre la session de l’espace servi et lance une synchronisation', async () => {
    const fake = fakeServices({ outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'] }) }] })
    await renderLogin(fake)

    await fireEvent.changeText(screen.getByTestId('login-email'), ' sara@test ')
    await fireEvent.changeText(screen.getByTestId('login-password'), 'password')
    await fireEvent.press(screen.getByTestId('login-submit'))

    expect(fake.logins[0]).toEqual({ email: 'sara@test', password: 'password' })
    expect(fake.session.current).toMatchObject({ status: 'signedIn', profile: { spaces: ['driver'] } })
    expect(fake.syncCalls.length).toBeGreaterThan(0)
  })

  it('affiche le refus du serveur', async () => {
    const fake = fakeServices({ outcomes: [{ kind: 'refused', message: 'Adresse e-mail ou mot de passe incorrect.' }] })
    await renderLogin(fake)

    await fireEvent.changeText(screen.getByTestId('login-email'), 'sara@test')
    await fireEvent.changeText(screen.getByTestId('login-password'), 'faux')
    await fireEvent.press(screen.getByTestId('login-submit'))

    expect(screen.getByTestId('login-error')).toHaveTextContent('Adresse e-mail ou mot de passe incorrect.')
  })

  it('accès fermé pendant la synchronisation : retour ici, opérations conservées', async () => {
    const fake = fakeServices({
      pending: 4,
      outcomes: [{ kind: 'ok', token: 't1', profile: profile() }],
      reports: [{ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: 'revoked' }],
    })
    await renderLogin(fake)

    await act(() => fake.session.login({ email: 'sara@test', password: 'password' }))

    expect(await screen.findByTestId('login-notice')).toHaveTextContent('L’accès de cet appareil a été fermé. Contactez votre responsable.')
    expect(screen.getByTestId('login-pending')).toHaveTextContent('4 opérations en attente sont conservées sur l’appareil.')
  })
})
