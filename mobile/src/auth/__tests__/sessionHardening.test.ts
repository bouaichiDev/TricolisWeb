import type { AuthApi } from '../authApi'
import { Session } from '../session'
import type { LoginOutcome, Profile } from '../types'

const profile = (userId = 'U1', permissions = ['mobile.depot.access']): Profile => ({
  user: { id: userId, firstName: 'Sara', lastName: 'Agent', email: 'sara@test' },
  organization: { id: 'O1', name: 'Tricolis' },
  device: { id: 'D1' },
  spaces: ['depot'],
  depots: [{ id: 'DEP1', name: 'Paris', code: 'PAR' }],
  driver: null,
  permissions,
})

function setup(outcomes: LoginOutcome[], options: { pending?: number; atRisk?: { operations: number; media: number }; cached?: Profile | null; token?: string | null; me?: Awaited<ReturnType<AuthApi['me']>> } = {}) {
  const secrets = new Map<string, string>()
  if (options.token) secrets.set('mobile.token', options.token)
  const store = { profile: options.cached ?? null, reset: 0, forgotten: 0, loggedOut: [] as string[], me: options.me ?? 'offline' as Awaited<ReturnType<AuthApi['me']>> }

  const session = new Session({
    api: { login: async () => outcomes.shift() as LoginOutcome, me: async () => store.me, logout: async (token) => { store.loggedOut.push(token) } },
    secrets: { get: async (k) => secrets.get(k) ?? null, set: async (k, v) => { secrets.set(k, v) }, remove: async (k) => { secrets.delete(k) } },
    local: {
      pendingCount: async () => options.pending ?? 0,
      atRisk: async () => options.atRisk ?? { operations: 0, media: 0 },
      profile: async () => store.profile,
      saveProfile: async (p) => { store.profile = p },
      resetForAccount: async () => { store.reset++ },
      forgetPersonalData: async () => { store.forgotten++ },
    },
    device: async () => ({ deviceUid: 'device-uid-1', deviceName: 'Test', platform: 'android', appVersion: '1.0.0' }),
  })
  return { session, secrets, store }
}

const credentials = { email: 'autre@test', password: 'password' }

describe('changement de compte : les preuves refusées ne partent jamais en silence', () => {
  const risky = () => setup([{ kind: 'ok', token: 't2', profile: profile('U2') }], { cached: profile('U1'), atRisk: { operations: 3, media: 2 } })

  it('s’arrête et demande : rien n’est effacé, aucune session ouverte', async () => {
    const { session, store, secrets } = risky()

    await session.login(credentials)

    expect(session.current).toMatchObject({ status: 'signedOut', accountChange: { operations: 3, media: 2 } })
    expect(store.reset).toBe(0)
    expect(secrets.has('mobile.token')).toBe(false)
  })

  it('confirmer efface puis ouvre la session du nouveau compte', async () => {
    const { session, store, secrets } = risky()
    await session.login(credentials)

    await session.confirmAccountChange()

    expect(store.reset).toBe(1)
    expect(session.current.status).toBe('signedIn')
    expect(secrets.get('mobile.token')).toBe('t2')
  })

  it('renoncer ferme le jeton du nouveau compte et garde tout', async () => {
    const { session, store, secrets } = risky()
    await session.login(credentials)

    await session.cancelAccountChange()

    expect(store.reset).toBe(0)
    expect(store.loggedOut).toEqual(['t2'])
    expect(secrets.has('mobile.token')).toBe(false)
    expect(session.current).toMatchObject({ status: 'signedOut', notice: null })
    expect((session.current as { accountChange?: unknown }).accountChange).toBeUndefined()
  })

  it('sans demande en cours, confirmer ne fait rien', async () => {
    const { session, store } = setup([])

    await session.confirmAccountChange()

    expect(store.reset).toBe(0)
  })

  it('des opérations en attente restent bloquantes, avant toute question', async () => {
    const { session } = setup([{ kind: 'ok', token: 't2', profile: profile('U2') }], { cached: profile('U1'), pending: 1, atRisk: { operations: 3, media: 2 } })

    await session.login(credentials)

    expect(session.current).toMatchObject({ status: 'signedOut', notice: 'other-account', pending: 1 })
  })

  it('le même compte n’est pas concerné', async () => {
    const { session, store } = setup([{ kind: 'ok', token: 't1', profile: profile('U1') }], { cached: profile('U1'), atRisk: { operations: 3, media: 2 } })

    await session.login(credentials)

    expect(session.current.status).toBe('signedIn')
    expect(store.reset).toBe(0)
  })
})

describe('révocation', () => {
  it('retire les données personnelles du cache, garde la file ; un jeton expiré ne retire rien', async () => {
    const revoked = setup([], { cached: profile(), token: 't1', pending: 2 })
    await revoked.session.end('revoked')
    expect(revoked.store.forgotten).toBe(1)
    expect(revoked.session.current).toMatchObject({ notice: 'revoked', pending: 2 })

    const expired = setup([], { cached: profile(), token: 't1' })
    await expired.session.end('expired')
    expect(expired.store.forgotten).toBe(0)
  })

  it('un cache qu’on n’arrive pas à vider n’empêche pas de fermer la session', async () => {
    const { session, secrets } = setup([], { cached: profile(), token: 't1' })
    Object.assign(session, {})
    const failing = new Session({
      api: { login: async () => ({ kind: 'offline' }), me: async () => 'offline', logout: async () => undefined },
      secrets: { get: async () => null, set: async () => undefined, remove: async () => undefined },
      local: {
        pendingCount: async () => 0, atRisk: async () => ({ operations: 0, media: 0 }), profile: async () => null, saveProfile: async () => undefined,
        resetForAccount: async () => undefined, forgetPersonalData: async () => { throw new Error('base occupée') },
      },
      device: async () => ({ deviceUid: 'u', deviceName: 'n', platform: 'android', appVersion: null }),
    })

    await failing.end('revoked')

    expect(failing.current).toMatchObject({ status: 'signedOut', notice: 'revoked' })
    expect(secrets.get('mobile.token')).toBe('t1')
  })
})

describe('rafraîchir le profil au retour de l’application', () => {
  async function signedIn(me: Awaited<ReturnType<AuthApi['me']>>) {
    const context = setup([], { cached: profile(), token: 't1', me: 'offline' })
    await context.session.restore()
    context.store.me = me
    return context
  }

  it('reprend les permissions changées', async () => {
    const { session } = await signedIn(profile('U1', ['mobile.depot.access', 'tours.prepare']))

    await session.refresh()

    expect(session.current).toMatchObject({ status: 'signedIn', profile: { permissions: ['mobile.depot.access', 'tours.prepare'] } })
  })

  it.each([
    ['unauthorized', 'expired'],
    ['revoked', 'revoked'],
  ] as const)('%s ferme la session (%s)', async (me, notice) => {
    const { session } = await signedIn(me)

    await session.refresh()

    expect(session.current).toMatchObject({ status: 'signedOut', notice })
  })

  it('hors ligne, rien ne change', async () => {
    const { session } = await signedIn('offline')

    await session.refresh()

    expect(session.current.status).toBe('signedIn')
  })

  it('sans session ouverte, ne demande rien', async () => {
    const { session } = setup([], { me: 'revoked' })

    await session.refresh()

    expect(session.current.status).toBe('loading')
  })
})
