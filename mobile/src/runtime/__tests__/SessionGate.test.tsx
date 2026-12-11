import { profile } from '@/testing/fakeServices'

import { targetFor } from '../SessionGate'

describe('garde de session', () => {
  it('envoie à la connexion tant que la session est fermée', () => {
    expect(targetFor({ status: 'signedOut', notice: null, error: null, pending: 0 }, 'depot')).toBe('/login')
    expect(targetFor({ status: 'signedOut', notice: null, error: null, pending: 0 }, '(auth)')).toBeNull()
  })

  it('envoie au choix de l’organisation', () => {
    expect(targetFor({ status: 'choosing', organizations: [] }, '(auth)')).toBe('/organization')
  })

  it('ouvre l’espace servi par la session, jamais un autre', () => {
    const driverOnly = { status: 'signedIn' as const, profile: profile({ spaces: ['driver'] }) }

    expect(targetFor(driverOnly, '(auth)')).toBe('/driver')
    expect(targetFor(driverOnly, 'depot')).toBe('/driver')
    expect(targetFor(driverOnly, 'driver')).toBeNull()
    expect(targetFor({ status: 'signedIn', profile: profile() }, undefined)).toBe('/depot')
  })

  it('laisse l’écran de synchronisation ouvert', () => {
    expect(targetFor({ status: 'signedIn', profile: profile() }, 'sync')).toBeNull()
  })
})
