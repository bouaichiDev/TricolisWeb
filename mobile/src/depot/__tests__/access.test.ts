import { depotAccess } from '../access'

describe('ce que les permissions reçues du serveur ouvrent', () => {
  it('rien sans permission', () => {
    expect(depotAccess([])).toEqual({ receptions: false, check: false, closeReception: false, closePartial: false, refuse: false, claim: false, stock: false, pallets: false, aliases: false, locationsCreate: false, locationsUpdate: false, provisional: false, store: false, prepare: false, returns: false, pickups: false, transfers: false, inventory: false })
  })

  it('sans `receptions.view`, le flux ne sert ni réception ni colis : ni réceptions, ni stock, ni rangement, même avec leurs autres droits', () => {
    expect(depotAccess(['receptions.check', 'receptions.close', 'packages.store'])).toMatchObject({ receptions: false, check: false, closeReception: false, stock: false, store: false })
  })

  it('`receptions.view` ouvre la lecture ; constater, clôturer et ranger gardent leur droit', () => {
    expect(depotAccess(['receptions.view'])).toMatchObject({ receptions: true, stock: true, check: false, closeReception: false, store: false })
    expect(depotAccess(['receptions.view', 'receptions.check', 'receptions.close', 'packages.store'])).toMatchObject({ check: true, closeReception: true, store: true })
  })

  it('la clôture partielle demande son droit distinct, en plus de clôturer', () => {
    expect(depotAccess(['receptions.view', 'receptions.close'])).toMatchObject({ closeReception: true, closePartial: false })
    expect(depotAccess(['receptions.view', 'receptions.close_partial'])).toMatchObject({ closeReception: false, closePartial: false })
    expect(depotAccess(['receptions.view', 'receptions.close', 'receptions.close_partial'])).toMatchObject({ closeReception: true, closePartial: true })
  })

  it('préparation et retours restent ouverts sans `receptions.view` : leur flux est servi', () => {
    expect(depotAccess(['tours.prepare', 'tours.receive_returns'])).toMatchObject({ prepare: true, returns: true })
  })
})
