import { departureAddress, departureNavigationUrl, formatDistance, formatDuration, formatVolume, formatWeight, tourDuration, tourWindow } from '../tourCard'

const day = (hour: string, date = '2026-11-04') => `${date}T${hour}:00+00:00`

describe('la ligne de dates', () => {
  it('même jour : une date, deux heures', () => {
    expect(tourWindow({ plannedStartAt: day('08:00'), plannedEndAt: day('17:30') })).toBe('04/11/2026 · 08:00 – 17:30')
  })

  it('plusieurs jours : deux dates avec leurs heures', () => {
    expect(tourWindow({ plannedStartAt: day('22:00'), plannedEndAt: day('06:00', '2026-11-05') })).toBe('04/11/2026 22:00 → 05/11/2026 06:00')
  })

  it('une heure manque : seulement ce qui est connu', () => {
    expect(tourWindow({ date: '2026-11-04', plannedStartAt: day('08:00'), plannedEndAt: null })).toBe('04/11/2026 · 08:00')
    expect(tourWindow({ date: '2026-11-04', plannedStartAt: null, plannedEndAt: day('17:30') })).toBe('04/11/2026 · 17:30')
    expect(tourWindow({ date: '2026-11-04', plannedStartAt: null, plannedEndAt: null })).toBe('04/11/2026')
    expect(tourWindow({ date: null, plannedStartAt: null, plannedEndAt: null })).toBeNull()
  })

  it('changement d’heure : l’heure du lieu reste telle quelle, le jour aussi', () => {
    expect(tourWindow({ plannedStartAt: day('01:30', '2026-03-29'), plannedEndAt: day('03:30', '2026-03-29') })).toBe('29/03/2026 · 01:30 – 03:30')
    expect(tourWindow({ plannedStartAt: day('02:30', '2026-10-25'), plannedEndAt: day('02:45', '2026-10-25') })).toBe('25/10/2026 · 02:30 – 02:45')
  })
})

describe('la durée', () => {
  const facts = { distanceMeters: null, plannedMinutes: 480, estimatedMinutes: 300, weightKg: null, weightComplete: true, volumeM3: null, volumeComplete: true, departure: null }

  it('la durée réelle ne se confond pas avec la durée prévue', () => {
    expect(tourDuration({ actualStartAt: '2026-11-04T08:00:00Z', actualEndAt: '2026-11-04T14:30:00Z', card: facts })).toEqual({ minutes: 390, kind: 'actual' })
    expect(tourDuration({ actualStartAt: '2026-11-04T08:00:00Z', actualEndAt: null, card: facts })).toEqual({ minutes: 480, kind: 'planned' })
  })

  it('à défaut de plan, l’estimation ; sans rien, rien', () => {
    expect(tourDuration({ card: { ...facts, plannedMinutes: null } })).toEqual({ minutes: 300, kind: 'estimated' })
    expect(tourDuration({ card: { ...facts, plannedMinutes: null, estimatedMinutes: null } })).toBeNull()
    expect(tourDuration({})).toBeNull()
  })

  it('une horloge fausse ne donne pas de durée négative', () => {
    expect(tourDuration({ actualStartAt: '2026-11-04T14:00:00Z', actualEndAt: '2026-11-04T08:00:00Z', card: facts })).toEqual({ minutes: 480, kind: 'planned' })
  })
})

describe('les valeurs et leurs unités', () => {
  it('une donnée absente s’affiche « — », jamais 0', () => {
    for (const value of [formatDistance(null), formatDuration(null), formatWeight(null), formatVolume(null), formatDistance(undefined)]) expect(value).toBe('—')
  })

  it('distance en km, décimale française sous 100 km', () => {
    expect(formatDistance(12_500)).toBe('12,5 km')
    expect(formatDistance(8_000)).toBe('8 km')
    expect(formatDistance(1_250_400)).toBe('1 250 km')
  })

  it('durée', () => {
    expect(formatDuration(45)).toBe('45 min')
    expect(formatDuration(120)).toBe('2 h')
    expect(formatDuration(390)).toBe('6 h 30')
    expect(formatDuration(365)).toBe('6 h 05')
  })

  it('poids et volume ; un total incomplet est un minimum', () => {
    expect(formatWeight(84.25)).toBe('84,3 kg')
    expect(formatWeight(1_250)).toBe('1 250 kg')
    expect(formatWeight(84, false)).toBe('≥ 84 kg')
    expect(formatVolume(1.5)).toBe('1,5 m³')
    expect(formatVolume(0.125)).toBe('0,13 m³')
    expect(formatVolume(2, false)).toBe('≥ 2 m³')
  })
})

describe('le départ', () => {
  const depot = { name: 'Dépôt Nord', line1: '12 rue du Port', postalCode: '1003', city: 'Lausanne', latitude: 46.5, longitude: 6.6 }

  it('une adresse courte, de ce qui est connu', () => {
    expect(departureAddress(depot)).toBe('12 rue du Port, 1003 Lausanne')
    expect(departureAddress({ ...depot, line1: null })).toBe('1003 Lausanne')
    expect(departureAddress({ ...depot, line1: null, postalCode: null, city: null })).toBeNull()
  })

  it('la navigation seulement avec de vraies coordonnées', () => {
    expect(departureNavigationUrl(depot)).toBe('https://www.google.com/maps/dir/?api=1&destination=46.5,6.6')
    expect(departureNavigationUrl({ ...depot, latitude: null })).toBeNull()
  })
})
