import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  DEFAULT_TIME_ZONE,
  displayTimeZone,
  formatMoment,
  formatWallClock,
  fromOrganizationInput,
  organizationDay,
  setDisplayTimeZone,
  shiftDay,
  toOrganizationInput,
} from './timeZone'

const TIME: Intl.DateTimeFormatOptions = { timeStyle: 'short' }
const DATE: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' }

describe('le fuseau de l’organisation, pas celui du navigateur', () => {
  beforeEach(() => setDisplayTimeZone('Africa/Casablanca'))
  afterEach(() => setDisplayTimeZone(null))

  it('retombe sur Casablanca sans fuseau, ou avec un fuseau illisible', () => {
    setDisplayTimeZone('Mars/Olympus')
    expect(displayTimeZone()).toBe(DEFAULT_TIME_ZONE)
    setDisplayTimeZone(undefined)
    expect(displayTimeZone()).toBe('Africa/Casablanca')
  })

  it('passe minuit à Casablanca : 23:30 UTC en été, c’est déjà demain à 00:30', () => {
    expect(formatMoment('2026-07-01T23:30:00Z', 'fr-CH', TIME)).toBe('00:30')
    expect(formatMoment('2026-07-01T23:30:00Z', 'fr-CH', DATE)).toBe('02.07.2026')
    expect(organizationDay(new Date('2026-07-01T23:30:00Z'))).toBe('2026-07-02')
  })

  it('suit le Ramadan, UTC+0 : la même heure reste le jour même', () => {
    expect(formatMoment('2026-03-01T23:30:00Z', 'fr-CH', TIME)).toBe('23:30')
    expect(formatMoment('2026-03-01T23:30:00Z', 'fr-CH', DATE)).toBe('01.03.2026')
    expect(organizationDay(new Date('2026-03-01T23:30:00Z'))).toBe('2026-03-01')
  })

  it('passe les changements d’heure de 2026 : 22 mars, 25 octobre', () => {
    expect(formatMoment('2026-03-22T01:59:00Z', 'fr-CH', TIME)).toBe('01:59')
    expect(formatMoment('2026-03-22T02:43:41Z', 'fr-CH', TIME)).toBe('03:43')
    expect(formatMoment('2026-10-24T22:30:00Z', 'fr-CH', TIME)).toBe('23:30')
  })

  it('suit un autre fuseau d’organisation', () => {
    setDisplayTimeZone('Europe/Paris')
    expect(formatMoment('2026-07-01T10:00:00Z', 'fr-CH', TIME)).toBe('12:00')
    setDisplayTimeZone('America/New_York')
    expect(formatMoment('2026-07-01T10:00:00Z', 'fr-CH', TIME)).toBe('06:00')
  })

  it('ne décale jamais une date pure, ni une heure murale, quel que soit le fuseau', () => {
    for (const zone of ['Africa/Casablanca', 'America/New_York', 'Pacific/Auckland']) {
      setDisplayTimeZone(zone)
      expect(formatMoment('2026-03-22', 'fr-CH', DATE)).toBe('22.03.2026')
      expect(formatMoment('2026-03-22T09:15:00', 'fr-CH', TIME)).toBe('09:15')
      expect(formatWallClock('2026-07-01T08:00:00+00:00', 'fr-CH', TIME)).toBe('08:00')
    }
  })

  it('rend null pour une valeur vide ou illisible', () => {
    expect(formatMoment(null, 'fr-CH', TIME)).toBeNull()
    expect(formatMoment('', 'fr-CH', TIME)).toBeNull()
    expect(formatMoment('n’importe quoi', 'fr-CH', TIME)).toBeNull()
  })

  it('aller-retour d’un champ datetime-local à l’heure de l’organisation', () => {
    expect(toOrganizationInput('2026-07-01T23:30:00Z')).toBe('2026-07-02T00:30')
    expect(fromOrganizationInput('2026-07-02T00:30')).toBe('2026-07-01T23:30:00.000Z')
    expect(fromOrganizationInput('2026-03-01T23:30')).toBe('2026-03-01T23:30:00.000Z')
    expect(toOrganizationInput(fromOrganizationInput('2026-11-15T08:05'))).toBe('2026-11-15T08:05')
    expect(toOrganizationInput(null)).toBe('')
  })

  it('tranche une heure qui n’existe pas, sans la perdre', () => {
    const instant = fromOrganizationInput('2026-03-22T02:30')

    expect(Number.isNaN(Date.parse(instant))).toBe(false)
    expect(['2026-03-22T01:30:00.000Z', '2026-03-22T02:30:00.000Z']).toContain(instant)
  })

  it('décale un jour sans fuseau', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28')
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01')
  })
})
