import { EntityCache } from '@/offline/cache'
import { depotReturnsDb } from '@/testing/depotReturnsDb'
import { receptionDb } from '@/testing/receptionDb'
import { stockDb } from '@/testing/stockDb'
import { tourLine, toursDb } from '@/testing/toursDb'

import { depotAccess } from '../access'
import { lookupCode, type ScanSources } from '../scan/lookup'

const everything = depotAccess(['receptions.view', 'receptions.check', 'packages.store', 'tours.prepare', 'tours.receive_returns'])

async function sources() {
  const receptions = await receptionDb()
  const stock = await stockDb()
  const tours = await toursDb()
  const depotReturns = await depotReturnsDb()
  return { receptions, stock, tours, depotReturns, referentials: () => new EntityCache(tours.db).referential() }
}

describe('la lecture d’un code scanné', () => {
  it('un emplacement du dépôt, par code-barres ou par code', async () => {
    const s = await sources()
    expect((await lookupCode(s, 'D1', 'LOC-A01', everything)).location).toMatchObject({ code: 'A-01' })
    expect((await lookupCode(s, 'D1', 'a-02', everything)).location).toMatchObject({ code: 'A-02' })
  })

  it('les colis du stock, sans casse', async () => {
    const s = await sources()
    expect((await lookupCode(s, 'D1', 'b-2', everything)).packages.map((pkg) => pkg.id)).toEqual(['KB-2'])
  })

  it('un colis d’une réception du dépôt : attendu il reste à constater, constaté non', async () => {
    const s = await sources()
    expect((await lookupCode(s, 'D1', 'B-1', everything)).receptions).toEqual([{ receptionId: 'R1', number: 'IKEA-45879', open: true, toCheck: true }])

    const view = await s.receptions.view()
    await s.receptions.commands.check(view, view.packages[0], { presence: 'received', condition: 'intact', comment: null })
    expect((await lookupCode(s, 'D1', 'B-1', everything)).receptions).toEqual([{ receptionId: 'R1', number: 'IKEA-45879', open: true, toCheck: false }])
  })

  it('une réception d’un autre dépôt ne remonte pas', async () => {
    const s = await sources()
    expect((await lookupCode(s, 'D2', 'B-1', everything)).receptions).toEqual([])
  })

  it('une ligne de tournée : à préparer, ou figée', async () => {
    const s = await sources()
    expect((await lookupCode(s, 'D1', 'B-1', everything)).tours).toEqual([{ tourId: 'T1', number: 'T-JOUR', frozen: false, loaded: false }])

    await s.tours.db.transaction((tx) => new EntityCache(s.tours.db).applyRows(tx, { tourPackages: [tourLine('OSP2', 'T1', 'B-2', { preparation: 'unloaded' })] }, 'depot:D1'))
    expect((await lookupCode(s, 'D1', 'B-2', everything)).tours).toEqual([{ tourId: 'T1', number: 'T-JOUR', frozen: true, loaded: false }])
  })

  it('une ligne chargée se dit chargée, quand le référentiel donne ce code', async () => {
    const s = await sources()
    await s.tours.db.run("UPDATE referentials SET data = json_set(data, '$.settings.loading', json('{\"loaded\":\"loaded\"}'))")
    await s.tours.db.transaction((tx) => new EntityCache(s.tours.db).applyRows(tx, { tourPackages: [tourLine('OSP2', 'T1', 'B-2', { preparation: 'loaded' })] }, 'depot:D1'))

    expect((await lookupCode(s, 'D1', 'B-2', everything)).tours).toEqual([{ tourId: 'T1', number: 'T-JOUR', frozen: true, loaded: true }])
  })

  it('un colis d’un retour : à confirmer, ou déjà traité', async () => {
    const s = await sources()
    expect((await lookupCode(s, 'D1', 'R-1', everything)).returns).toEqual([{ tourId: 'T5', number: 'T-RETOUR', confirmable: true }])
    expect((await lookupCode(s, 'D1', 'R-4', everything)).returns).toEqual([{ tourId: 'T5', number: 'T-RETOUR', confirmable: false }])
  })

  it('ne lit rien de ce que l’agent ne peut pas ouvrir', async () => {
    const read: string[] = []
    const spy = <T>(name: string): T => { read.push(name); throw new Error('lecture interdite') }
    const s: ScanSources = {
      stock: { repository: { findLocation: async () => null, findPackages: () => spy('stock') } },
      receptions: { repository: { linesForCode: () => spy('receptions') } },
      tours: { repository: { linesForCode: () => spy('tours'), codes: () => spy('codes') } },
      depotReturns: { repository: { list: () => spy('returns'), find: () => spy('find') } },
      referentials: () => spy('referentials'),
    }

    expect(await lookupCode(s, 'D1', 'B-1', depotAccess([]))).toEqual({ location: null, packages: [], receptions: [], tours: [], returns: [] })
    expect(read).toEqual([])
  })

  it('une source en panne ne fait pas tomber les autres : elle ne trouve rien', async () => {
    const s = await sources()
    const broken = { ...s, tours: { get repository(): never { throw new Error('base occupée') } } }

    const found = await lookupCode(broken, 'D1', 'B-1', everything)
    expect(found.tours).toEqual([])
    expect(found.packages.map((pkg) => pkg.id)).toEqual(['KB-1'])
  })
})
