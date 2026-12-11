import { dayOf, formatDate, formatDateTime, formatPlainDate, formatWallTime, formatTime, setDisplayTimeZone, startOfZoneDay } from '../dates'

const CASABLANCA = 'Africa/Casablanca'

describe('affichage dans le fuseau de l’organisation', () => {
  afterEach(() => setDisplayTimeZone(null))

  describe('à l’approche de minuit à Casablanca', () => {
    beforeEach(() => setDisplayTimeZone(CASABLANCA))

    it('23 h 30 UTC un 3 novembre (UTC+1 hors ramadan) : déjà le 4 à Casablanca, 00:30', () => {
      const instant = '2026-11-03T23:30:00.000Z'
      expect(formatTime(instant)).toBe('00:30')
      expect(formatDate(instant)).toBe('04/11/2026')
      expect(formatDateTime(instant)).toContain('04/11/2026')
      expect(formatDateTime(instant)).toContain('00:30')
      expect(dayOf(new Date(instant))).toBe('2026-11-04')
    })

    it('22 h 59 UTC : encore le 3, une minute avant minuit', () => {
      const instant = '2026-11-03T22:59:00.000Z'
      expect(formatTime(instant)).toBe('23:59')
      expect(formatDate(instant)).toBe('03/11/2026')
      expect(dayOf(new Date(instant))).toBe('2026-11-03')
    })

    it('le début du jour à Casablanca, et la veille', () => {
      expect(startOfZoneDay(new Date('2026-11-03T23:30:00.000Z')).toISOString()).toBe('2026-11-03T23:00:00.000Z')
      expect(startOfZoneDay(new Date('2026-11-03T23:30:00.000Z'), -1).toISOString()).toBe('2026-11-02T23:00:00.000Z')
    })
  })

  describe('une date pure ne bouge jamais', () => {
    it.each([CASABLANCA, 'Pacific/Kiritimati', 'Pacific/Pago_Pago', null])('fuseau %s', (zone) => {
      setDisplayTimeZone(zone)
      expect(formatPlainDate('2026-11-04')).toBe('04/11/2026')
      expect(formatPlainDate('2026-01-01')).toBe('01/01/2026')
    })

    it('même sur un appareil loin de l’organisation', () => {
      const device = process.env.TZ
      for (const zone of ['Pacific/Pago_Pago', 'Pacific/Kiritimati', 'Africa/Casablanca']) {
        process.env.TZ = zone
        setDisplayTimeZone(CASABLANCA)
        expect(formatPlainDate('2026-11-04')).toBe('04/11/2026')
      }
      process.env.TZ = device
    })

    it('une valeur illisible ne plante pas', () => {
      expect(formatPlainDate('demain')).toBe('demain')
      expect(formatPlainDate(null)).toBe('')
    })
  })

  describe('repli', () => {
    it('sans fuseau servi : celui de l’appareil', () => {
      const at = new Date(2026, 10, 3, 8, 5)
      expect(formatTime(at.toISOString())).toBe('08:05')
      expect(formatDate(at.toISOString())).toBe('03/11/2026')
      expect(dayOf(at)).toBe('2026-11-03')
      expect(startOfZoneDay(at, -1).getTime()).toBe(new Date(2026, 10, 2).getTime())
    })

    it.each([['inconnu', 'Mars/Olympus'], ['nombre', 42], ['vide', ''], ['absent', undefined]])('fuseau %s : celui de l’appareil, sans plantage', (_label, zone) => {
      setDisplayTimeZone(zone)
      const at = new Date(2026, 10, 3, 8, 5)
      expect(formatTime(at.toISOString())).toBe('08:05')
    })

    it('un instant illisible : un tiret, jamais « Invalid Date »', () => {
      setDisplayTimeZone(CASABLANCA)
      expect(formatTime('pas une heure')).toBe('—')
      expect(formatDate('pas une heure')).toBe('—')
      expect(formatDateTime('pas une heure')).toBe('—')
    })
  })

  it('le passage à l’heure d’été ne décale pas le début du jour (Paris, 29 mars 2026)', () => {
    setDisplayTimeZone('Europe/Paris')
    expect(startOfZoneDay(new Date('2026-03-29T12:00:00.000Z')).toISOString()).toBe('2026-03-28T23:00:00.000Z')
    expect(startOfZoneDay(new Date('2026-03-30T12:00:00.000Z')).toISOString()).toBe('2026-03-29T22:00:00.000Z')
    expect(startOfZoneDay(new Date('2026-03-30T12:00:00.000Z'), -1).toISOString()).toBe('2026-03-28T23:00:00.000Z')
  })
})

describe('une heure planifiée', () => {
  it('se lit telle quelle : ni le fuseau de l’organisation ni celui de l’appareil ne la décalent', () => {
    setDisplayTimeZone('Africa/Casablanca')
    expect(formatWallTime('2026-06-15T07:30:00+00:00')).toBe('07:30')
    setDisplayTimeZone(null)
    expect(formatWallTime('2026-06-15T23:45:00+00:00')).toBe('23:45')
  })

  it('illisible : rien d’inventé', () => {
    expect(formatWallTime('demain')).toBe('—')
  })
})
