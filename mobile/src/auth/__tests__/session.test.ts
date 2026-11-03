import type { AuthApi } from '../authApi'
import { Session } from '../session'
import type { LoginOutcome, Profile } from '../types'

const profile = (userId = 'U1', spaces: Profile['spaces'] = ['depot']): Profile => ({
  user: { id: userId, firstName: 'Sara', lastName: 'Agent', email: 'sara@test' },
  organization: { id: 'O1', name: 'Tricolis' },
  device: { id: 'D1' },
  spaces,
  depots: [{ id: 'DEP1', name: 'Paris', code: 'PAR' }],
  driver: null,
  permissions: ['mobile.depot.access'],
})

function setup(outcomes: LoginOutcome[], options: { pending?: number; cached?: Profile | null; token?: string | null; me?: Awaited<ReturnType<AuthApi['me']>> } = {}) {
  const secrets = new Map<string, string>()
  if (options.token) secrets.set('mobile.token', options.token)
  const store = { profile: options.cached ?? null, reset: 0 }
  const calls: { organizationId?: string | null }[] = []

  const api: AuthApi = {
    login: async (credentials) => { calls.push(credentials); return outcomes.shift() as LoginOutcome },
    me: async () => options.me ?? 'offline',
    logout: async () => undefined,
  }

  const session = new Session({
    api,
    secrets: { get: async (k) => secrets.get(k) ?? null, set: async (k, v) => { secrets.set(k, v) }, remove: async (k) => { secrets.delete(k) } },
    local: {
      pendingCount: async () => options.pending ?? 0,
      atRisk: async () => ({ operations: 0, media: 0 }),
      profile: async () => store.profile,
      saveProfile: async (p) => { store.profile = p },
      resetForAccount: async () => { store.reset++ },
      forgetPersonalData: async () => undefined,
    },
    device: async () => ({ deviceUid: 'device-uid-1', deviceName: 'Test', platform: 'android', appVersion: '1.0.0' }),
  })

  return { session, secrets, store, calls }
}

describe('session mobile', () => {
  it('ouvre l’espace du profil et garde le jeton dans le stockage sécurisé', async () => {
    const { session, secrets } = setup([{ kind: 'ok', token: 't1', profile: profile() }])

    await session.login({ email: 'sara@test', password: 'password' })

    expect(session.current).toMatchObject({ status: 'signedIn', profile: { spaces: ['depot'] } })
    expect(secrets.get('mobile.token')).toBe('t1')
  })

  it('demande l’organisation puis renvoie la même connexion avec le choix', async () => {
    const { session, calls } = setup([
      { kind: 'choose', organizations: [{ id: 'O1', name: 'A' }, { id: 'O2', name: 'B' }] },
      { kind: 'ok', token: 't1', profile: profile() },
    ])

    await session.login({ email: 'sara@test', password: 'password' })
    expect(session.current).toMatchObject({ status: 'choosing' })

    await session.chooseOrganization('O2')
    expect(calls[1]).toMatchObject({ email: 'sara@test', organizationId: 'O2' })
    expect(session.current.status).toBe('signedIn')
  })

  it('accès fermé : retour à la connexion, opérations en attente conservées', async () => {
    const { session, secrets } = setup([{ kind: 'ok', token: 't1', profile: profile() }], { pending: 3 })
    await session.login({ email: 'sara@test', password: 'password' })

    await session.end('revoked')

    expect(session.current).toEqual({ status: 'signedOut', notice: 'revoked', error: null, pending: 3 })
    expect(secrets.has('mobile.token')).toBe(false)
  })

  it('démarre hors ligne sur le profil en cache', async () => {
    const { session } = setup([], { cached: profile('U1', ['driver']), token: 't1', me: 'offline' })

    await session.restore()

    expect(session.current).toMatchObject({ status: 'signedIn', profile: { spaces: ['driver'] } })
  })

  it('au démarrage, un jeton refusé ramène à la connexion', async () => {
    const { session } = setup([], { cached: profile(), token: 't1', me: 'unauthorized' })

    await session.restore()

    expect(session.current).toMatchObject({ status: 'signedOut', notice: 'expired' })
  })

  it('refuse un autre compte tant que des opérations attendent', async () => {
    const { session, secrets, store } = setup([{ kind: 'ok', token: 't2', profile: profile('U2') }], { pending: 2, cached: profile('U1') })

    await session.login({ email: 'autre@test', password: 'password' })

    expect(session.current).toMatchObject({ status: 'signedOut', notice: 'other-account', pending: 2 })
    expect(secrets.has('mobile.token')).toBe(false)
    expect(store.reset).toBe(0)
  })

  it('un autre compte sans attente efface le cache du précédent', async () => {
    const { session, store } = setup([{ kind: 'ok', token: 't2', profile: profile('U2') }], { cached: profile('U1') })

    await session.login({ email: 'autre@test', password: 'password' })

    expect(store.reset).toBe(1)
    expect(session.current.status).toBe('signedIn')
  })

  it('affiche le refus du serveur tel quel', async () => {
    const { session } = setup([{ kind: 'refused', message: 'Adresse e-mail ou mot de passe incorrect.' }])

    await session.login({ email: 'sara@test', password: 'faux' })

    expect(session.current).toMatchObject({ status: 'signedOut', error: 'Adresse e-mail ou mot de passe incorrect.' })
  })

  it('traite le même compte dans une autre organisation comme un autre compte', async () => {
    const other = { ...profile('U1'), organization: { id: 'O2', name: 'Autre' } }
    const { session, store } = setup([{ kind: 'ok', token: 't2', profile: other }], { pending: 1, cached: profile('U1') })

    await session.login({ email: 'sara@test', password: 'password' })

    expect(session.current).toMatchObject({ status: 'signedOut', notice: 'other-account' })
    expect(store.reset).toBe(0)
  })

  it('ferme une session sans dépôt ni tournée', async () => {
    const { session, secrets } = setup([], { cached: profile(), token: 't1', me: profile('U1', []) })

    await session.restore()

    expect(session.current).toMatchObject({ status: 'signedOut', notice: 'unassigned' })
    expect(secrets.has('mobile.token')).toBe(false)
  })

  it('garde la session d’une fiche désactivée tant que des gestes attendent : la file part, et le jeton reste', async () => {
    const { session, secrets } = setup([], { cached: profile('U1', ['driver']), token: 't1', me: profile('U1', []), pending: 2 })

    await session.restore()

    expect(session.current).toMatchObject({ status: 'signedIn', profile: { spaces: ['driver'] } })
    expect(secrets.get('mobile.token')).toBe('t1')
  })

  it('une connexion sans aucun espace reste refusée, même avec une file en attente', async () => {
    const { session, secrets } = setup([{ kind: 'ok', token: 't1', profile: profile('U1', []) }], { pending: 2, cached: profile('U1') })

    await session.login({ email: 'a@b.test', password: 'x' })

    expect(session.current).toMatchObject({ status: 'signedOut', notice: 'unassigned' })
    expect(secrets.has('mobile.token')).toBe(false)
  })

  it('ne reste pas bloquée au démarrage si le stockage échoue', async () => {
    const { session, secrets } = setup([], { token: 't1' })
    secrets.get = () => { throw new Error('Keystore indisponible') }

    await session.restore()

    expect(session.current.status).toBe('signedOut')
  })
})
