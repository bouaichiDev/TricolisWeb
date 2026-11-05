import { depotReturnsDb } from '@/testing/depotReturnsDb'

import { returnItems, truckStillOut, unknownScan } from '../returns/scanHints'

describe('la liste du retour, à plat pour être virtualisée', () => {
  it('les groupes dans l’ordre, chacun suivi de ses colis ; un groupe vide n’apparaît pas', async () => {
    const { repository } = await depotReturnsDb()
    const items = returnItems((await repository.detail('T5'))!)

    expect(items.map((item) => (item.kind === 'group' ? `#${item.key}:${item.count}` : item.line.barcode))).toEqual(['#toConfirm:3', 'R-1', 'R-2', 'R-3', '#discrepancies:1', 'R-5', '#confirmed:1', 'R-4'])
    expect(returnItems({ groups: { toConfirm: [], discrepancies: [], confirmed: [] } })).toEqual([])
  })
})

describe('un colis caché par la règle du camion (`TourDeparture::truckNotExpected`)', () => {
  const view = (patch: object = {}) => ({ tourStatus: 'in_progress', submittedAt: null, reconciledAt: null, codes: { terminalTourStatuses: ['completed'] }, ...patch })

  it('le camion n’est pas rentré tant que la tournée continue sans déclaration ni clôture', () => {
    expect(truckStillOut(view())).toBe(true)
    expect(truckStillOut(view({ submittedAt: '2026-10-31T17:30:00Z' }))).toBe(false)
    expect(truckStillOut(view({ reconciledAt: '2026-10-31T17:30:00Z' }))).toBe(false)
    expect(truckStillOut(view({ tourStatus: 'completed' }))).toBe(false)
  })

  it('chargé sur cette tournée d’après la préparation : dans le camion, plus sûr que tout le reste', () => {
    expect(unknownScan({ loadedHere: true, elsewhere: ['T-2'], stillOut: true })).toBe('inTruck')
  })

  it('sinon l’autre tournée qui le porte, puis le doute dit franchement, enfin l’inconnu', () => {
    expect(unknownScan({ loadedHere: false, elsewhere: ['T-2'], stillOut: true })).toBe('otherTour')
    expect(unknownScan({ loadedHere: false, elsewhere: [], stillOut: true })).toBe('maybeInTruck')
    expect(unknownScan({ loadedHere: false, elsewhere: [], stillOut: false })).toBe('unknown')
  })

  it('la lecture du colis chargé : par son code, sur cette tournée seulement, et seulement s’il est chargé', async () => {
    const { db, repository, cache } = await depotReturnsDb()
    const line = (id: string, tourId: string, barcode: string, preparation: string) => ({ id, tourId, package: { barcode }, preparation })
    await db.transaction((tx) => cache.applyRows(tx, { tourPackages: [line('A', 'T5', 'H-1', 'loaded'), line('B', 'T5', 'H-2', 'prepared'), line('C', 'T6', 'H-3', 'loaded')] }, 'depot:D1'))
    const view = (await repository.detail('T5'))!

    expect(await repository.loadedOn(view, 'h-1')).toBe(true)
    expect(await repository.loadedOn(view, 'H-2')).toBe(false)
    expect(await repository.loadedOn(view, 'H-3')).toBe(false)
    expect(await repository.loadedOn(view, 'ZZZ')).toBe(false)
  })
})
