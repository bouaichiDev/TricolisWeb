import { formatSeconds, navigationApps, project, remaining } from '../route'
import { tourDuration } from '../tourCard'

const leg = (distance: number | null, seconds: number | null, waiting = 0) => ({ arrivalAt: null, departureAt: null, legDistanceMeters: distance, legSeconds: seconds, waitingSeconds: waiting, late: false })

describe('ce qui reste à rouler', () => {
  it('additionne les tronçons des arrêts pas encore faits, attentes comprises', () => {
    const stops = [{ id: 'A', estimate: leg(5_000, 600) }, { id: 'B', estimate: leg(12_000, 900, 300) }, { id: 'C', estimate: leg(3_000, 300) }]

    expect(remaining(stops, new Set(['A']))).toEqual({ distanceMeters: 15_000, seconds: 1_500, complete: true })
  })

  it('un tronçon inconnu rend le reste incomplet ; rien de connu, rien d’inventé', () => {
    expect(remaining([{ id: 'A', estimate: leg(5_000, 600) }, { id: 'B', estimate: leg(null, null) }], new Set())).toMatchObject({ distanceMeters: 5_000, complete: false })
    expect(remaining([{ id: 'A', estimate: null }], new Set())).toEqual({ distanceMeters: null, seconds: null, complete: false })
  })

  it('compte le retour au point d’arrivée : rien de fait, le reste vaut tout le trajet', () => {
    const stops = [{ id: 'A', estimate: leg(0, 0) }, { id: 'B', estimate: leg(8_300, 1_800) }]

    expect(remaining(stops, new Set(), { legDistanceMeters: 8_600, legSeconds: 1_300 })).toEqual({ distanceMeters: 16_900, seconds: 3_100, complete: true })
    expect(remaining(stops, new Set(['A', 'B']), { legDistanceMeters: 8_600, legSeconds: 1_300 })).toEqual({ distanceMeters: 8_600, seconds: 1_300, complete: true })
    // Retour inconnu (ou estimé d'une version sans ce tronçon) : un minimum, signalé incomplet.
    expect(remaining(stops, new Set(), { legDistanceMeters: null, legSeconds: null })).toMatchObject({ distanceMeters: 8_300, complete: false })
  })

  it('les durées se lisent en heures et minutes', () => {
    expect(formatSeconds(2_700)).toBe('45 min')
    expect(formatSeconds(5_400)).toBe('1 h 30')
    expect(formatSeconds(null)).toBe('—')
  })
})

describe('la durée de la carte', () => {
  it('l’itinéraire calculé passe avant la fenêtre saisie ; le réel passe avant tout', () => {
    const card = { distanceMeters: null, plannedMinutes: 480, estimatedMinutes: null, weightKg: null, weightComplete: true, volumeM3: null, volumeComplete: true, departure: null }

    expect(tourDuration({ card, route: { totalSeconds: 25_200 } })).toEqual({ minutes: 420, kind: 'estimated' })
    expect(tourDuration({ card, route: null })).toEqual({ minutes: 480, kind: 'planned' })
    expect(tourDuration({ card, route: { totalSeconds: 25_200 }, actualStartAt: '2026-11-05T08:00:00Z', actualEndAt: '2026-11-05T15:00:00Z' })).toEqual({ minutes: 420, kind: 'actual' })
  })
})

describe('la navigation', () => {
  it('propose Google Maps et Waze ; Plans en plus sur iOS', () => {
    expect(navigationApps(46.5, 6.6, 'android').map(({ key }) => key)).toEqual(['google', 'waze'])
    expect(navigationApps(46.5, 6.6, 'ios').map(({ key }) => key)).toEqual(['google', 'waze', 'apple'])
    expect(navigationApps(46.5, 6.6, 'android')[0].url).toBe('https://www.google.com/maps/dir/?api=1&destination=46.5,6.6&travelmode=driving')
  })
})

describe('le schéma', () => {
  it('garde tous les points dans le cadre, le nord en haut', () => {
    const points: [number, number][] = [[46.5, 6.6], [46.6, 6.7], [46.45, 6.55]]
    const at = project(points, 300, 200)

    for (const point of points) {
      const [x, y] = at(point)
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x).toBeLessThanOrEqual(300)
      expect(y).toBeGreaterThanOrEqual(0)
      expect(y).toBeLessThanOrEqual(200)
    }
    expect(at([46.6, 6.7])[1]).toBeLessThan(at([46.45, 6.55])[1])
  })
})
