import type { SessionState } from '@/auth/session'
import { profile } from '@/testing/fakeServices'

import { organizationTimeZone } from '../displayZone'

const referentials = (settings: Record<string, unknown>) => ({ statuses: [], transitions: [], settings })
const signedIn = (timezone?: string): SessionState => ({ status: 'signedIn', profile: profile({ organization: { id: 'O1', name: 'Démo', timezone } }) } as SessionState)

describe('le fuseau d’affichage', () => {
  it('celui des référentiels d’abord', () => {
    expect(organizationTimeZone(referentials({ timezone: 'Africa/Casablanca' }), signedIn('Europe/Paris'))).toBe('Africa/Casablanca')
  })

  it('à défaut, celui du profil de la session', () => {
    expect(organizationTimeZone(referentials({}), signedIn('Africa/Casablanca'))).toBe('Africa/Casablanca')
    expect(organizationTimeZone(null, signedIn('Africa/Casablanca'))).toBe('Africa/Casablanca')
  })

  it('rien de servi (serveur plus ancien, session fermée) : aucun, donc l’appareil', () => {
    expect(organizationTimeZone(referentials({}), signedIn())).toBeNull()
    expect(organizationTimeZone(null, { status: 'signedOut' } as SessionState)).toBeNull()
  })
})
