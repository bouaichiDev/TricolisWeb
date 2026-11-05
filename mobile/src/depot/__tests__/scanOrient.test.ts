import { depotAccess } from '../access'
import { destinationHref, orientScan, type ScanMatches } from '../scan/orient'

const everything = depotAccess(['receptions.view', 'receptions.check', 'packages.store', 'tours.prepare', 'tours.receive_returns'])
const none: ScanMatches = { location: null, packages: [], receptions: [], tours: [], returns: [] }
const orient = (matches: Partial<ScanMatches>, access = everything) => orientScan('B-1', 'D1', { ...none, ...matches }, access)
const kinds = (matches: Partial<ScanMatches>, access = everything) => orient(matches, access).destinations.map((destination) => destination.kind)

const location = { id: 'L1', code: 'A-01' }
const stocked = { id: 'KB-1' }
const expected = { receptionId: 'R1', number: 'IKEA-1', open: true, toCheck: true }
const done = { ...expected, toCheck: false }
const toPrepare = { tourId: 'T1', number: 'T-JOUR', frozen: false, loaded: false }
const loaded = { ...toPrepare, frozen: true, loaded: true }
const toConfirm = { tourId: 'T5', number: 'T-RETOUR', confirmable: true }

describe('ce qu’est le code', () => {
  it('rien de connu : inconnu, aucun geste', () => {
    expect(orient({})).toMatchObject({ kind: 'unknown', code: 'B-1', destinations: [] })
  })

  it('un emplacement, avec le droit de ranger : on y range', () => {
    expect(orient({ location })).toMatchObject({ kind: 'location', destinations: [{ kind: 'store', code: 'A-01', depotId: 'D1' }] })
  })

  it('un emplacement sans ce droit : on le dit, aucun geste', () => {
    expect(orient({ location }, depotAccess(['receptions.view']))).toMatchObject({ kind: 'location', locationCode: 'A-01', destinations: [] })
  })

  it('deux colis du même code : jamais au hasard, on ouvre le stock pour choisir', () => {
    expect(orient({ packages: [stocked, { id: 'KB-1-BIS' }] })).toMatchObject({ kind: 'ambiguous', destinations: [{ kind: 'search', query: 'B-1' }] })
  })

  it('un colis chargé, caché du retour : dans le camion, plutôt qu’inconnu', () => {
    expect(orient({ tours: [loaded] })).toMatchObject({ kind: 'inTruck', tours: ['T-JOUR'], destinations: [] })
  })
})

describe('ce que l’agent peut en faire', () => {
  it('le travail d’abord : constat, confirmation de retour, préparation, puis la fiche', () => {
    expect(kinds({ packages: [stocked], receptions: [expected], returns: [toConfirm], tours: [toPrepare] })).toEqual(['check', 'confirm', 'prepare', 'package'])
  })

  it('un seul geste possible : il s’ouvre directement', () => {
    expect(orient({ packages: [stocked] }).direct).toBe(true)
    expect(orient({ location }).direct).toBe(true)
    expect(orient({ packages: [stocked], receptions: [expected] }).direct).toBe(false)
  })

  it('un colis déjà constaté ou dans une réception close ne se constate plus d’ici', () => {
    expect(kinds({ receptions: [done] })).toEqual([])
    expect(kinds({ receptions: [{ ...expected, open: false }] })).toEqual([])
    expect(orient({ receptions: [done] }).kind).toBe('handled')
  })

  it('une ligne figée ne se prépare plus ; un retour déjà confirmé ne se reconfirme pas', () => {
    expect(kinds({ tours: [{ ...toPrepare, frozen: true }] })).toEqual([])
    expect(kinds({ returns: [{ ...toConfirm, confirmable: false }] })).toEqual([])
  })

  it('chaque geste suit sa permission', () => {
    const matches = { packages: [stocked], receptions: [expected], returns: [toConfirm], tours: [toPrepare], location }
    expect(kinds(matches, depotAccess(['receptions.view']))).toEqual(['package'])
    expect(kinds(matches, depotAccess(['tours.prepare']))).toEqual(['prepare'])
    expect(kinds(matches, depotAccess(['tours.receive_returns']))).toEqual(['confirm'])
  })

  it('un emplacement et un colis du même code : les deux gestes sont offerts', () => {
    expect(kinds({ location, packages: [stocked] })).toEqual(['store', 'package'])
  })
})

describe('les chemins', () => {
  it('mènent aux écrans existants, le code en paramètre : c’est l’écran qui ouvre sa fiche, rien n’est écrit ici', () => {
    expect(destinationHref({ kind: 'store', code: 'A-01', depotId: 'D1' })).toBe('/depot/store?depot=D1&location=A-01')
    expect(destinationHref({ kind: 'check', receptionId: 'R1', number: 'IKEA-1', code: 'B 1' })).toBe('/depot/receptions/R1?check=B%201')
    expect(destinationHref({ kind: 'confirm', tourId: 'T5', number: 'T', code: 'B-1' })).toBe('/depot/returns/T5?confirm=B-1')
    expect(destinationHref({ kind: 'prepare', tourId: 'T1', number: 'T', depotId: 'D1', code: 'B-1' })).toBe('/depot/tours/T1?depot=D1&line=B-1')
    expect(destinationHref({ kind: 'package', packageId: 'KB-1', depotId: 'D1' })).toBe('/depot/packages/KB-1?depot=D1')
    expect(destinationHref({ kind: 'search', query: 'B-1' })).toBe('/depot/packages?q=B-1')
  })
})
