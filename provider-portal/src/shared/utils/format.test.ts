import { afterEach, describe, expect, it, vi } from 'vitest'

import { setDisplayTimeZone } from './timeZone'

/** Le module de formatage, rechargé avec un navigateur dans ce fuseau. */
async function formatIn(timeZone: string) {
  vi.stubEnv('TZ', timeZone)
  vi.resetModules()

  return import('./format')
}

describe('dates du portail : le fuseau de l’organisation, quel que soit le navigateur', () => {
  afterEach(() => {
    setDisplayTimeZone(null)
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('garde le jour d’une date seule à l’ouest de Greenwich', async () => {
    const { formatDate } = await formatIn('America/New_York')

    // Le piège existe bien dans ce fuseau : sans précaution, on recule d'un jour.
    expect(new Date('2026-10-12').getDate()).toBe(11)
    expect(formatDate('2026-10-12')).toContain('12')
  })

  it('garde le jour d’une date seule à l’est de Greenwich', async () => {
    const { formatDate } = await formatIn('Europe/Zurich')

    expect(formatDate('2026-10-12')).toContain('12')
  })

  it('montre un horodatage UTC à l’heure de Casablanca, même sur un poste réglé ailleurs', async () => {
    const { formatDateTime } = await formatIn('Europe/Zurich')

    // 15:30 UTC = 16:30 à Casablanca (UTC+1), 17:30 à Zurich.
    expect(formatDateTime('2026-07-12T15:30:00.000000Z')).toContain('16:30')
  })

  it('montre une heure planifiée telle que saisie', async () => {
    const { formatPlannedDateTime } = await formatIn('America/New_York')

    expect(formatPlannedDateTime('2026-10-12T08:00:00+00:00')).toContain('08:00')
  })
})
