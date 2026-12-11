import { setDisplayTimeZone } from '../dates'
import { delivery } from '../fr.delivery'

describe('créneau demandé d’un service', () => {
  afterEach(() => setDisplayTimeZone(null))

  it('se lit tel que saisi, heure du lieu : le fuseau de l’organisation ne le décale pas', () => {
    // `requested_from/to` sont des heures murales rendues avec `+00:00` (même règle que `planned*`).
    setDisplayTimeZone('Africa/Casablanca')

    expect(delivery.window('2026-11-14T08:00:00+00:00', '2026-11-14T18:00:00+00:00')).toBe('Créneau 08:00 – 18:00')
    expect(delivery.window('2026-11-14T08:00:00+00:00', null)).toBe('Créneau 08:00')
    expect(delivery.window(null, null)).toBe('')
  })
})
