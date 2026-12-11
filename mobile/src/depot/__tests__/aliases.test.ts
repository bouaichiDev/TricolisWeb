import { AliasCommands } from '@/depot/aliases/commands'
import { StockRepository } from '@/depot/stock/repository'
import { TourRepository } from '@/depot/tours/repository'
import { aliasesOf, matchesCode } from '@/offline/codes'
import { EntityCache } from '@/offline/cache'
import { receptionDb } from '@/testing/receptionDb'
import { stockDb } from '@/testing/stockDb'
import { tourLine, toursDb } from '@/testing/toursDb'

describe('codes-barres alternatifs sur l’appareil', () => {
  it('reconnaît la référence ou un code externe, sans casse ni espaces, jamais un code vide', () => {
    const pkg = { barcode: 'TRC-PKG-000125', aliases: ['EXT-458963214'] }
    expect(matchesCode(pkg, ' ext-458963214 ')).toBe(true)
    expect(matchesCode(pkg, 'trc-pkg-000125')).toBe(true)
    expect(matchesCode(pkg, 'EXT-1')).toBe(false)
    expect(matchesCode(pkg, '  ')).toBe(false)
  })

  it('applique dans l’ordre les associations et retraits en attente', () => {
    expect(aliasesOf(['A'], [{ code: 'B', active: true }, { code: 'a', active: false }])).toEqual(['B'])
    expect(aliasesOf(undefined, [{ code: 'X', active: true }, { code: 'X', active: false }, { code: 'X', active: true }])).toEqual(['X'])
  })

  it('reconnaît en réception le code associé sur l’appareil, avant l’envoi', async () => {
    const { db, repository, view } = await receptionDb()
    const target = repository.findByBarcode(await view(), 'B-2')!
    await new AliasCommands(db).associate('D1', String(target.packageId), 'EXT-77')

    expect(repository.findByBarcode(await view(), 'EXT-77')?.id).toBe(target.id)
    expect((await repository.linesForCode('D1', 'EXT-77')).map(({ pkg }) => pkg.id)).toEqual([target.id])
  })

  it('reconnaît au stock et en préparation le code servi ou associé ici', async () => {
    const { db } = await stockDb()
    await new AliasCommands(db).associate('D1', 'KB-1', 'EXT-STOCK')
    expect((await new StockRepository(db).findPackages('D1', 'EXT-STOCK')).map((pkg) => pkg.id)).toEqual(['KB-1'])

    const tours = await toursDb()
    await tours.db.transaction((tx) => new EntityCache(tours.db).applyRows(tx, { tourPackages: [tourLine('OSP1', 'T1', 'B-1', { package: { id: 'KB-1', barcode: 'B-1', reference: null, weight: 1, length: null, width: null, height: null, aliases: ['EXT-SERVI'] } })] }, 'depot:D1'))
    const repository = new TourRepository(tours.db)
    expect((await repository.findLines(await tours.view(), 'EXT-SERVI')).map((line) => line.id)).toEqual(['OSP1'])
  })

  it('refuse d’associer un code vide et de retirer un code sans motif', async () => {
    const { db } = await stockDb()
    const commands = new AliasCommands(db)
    await expect(commands.associate('D1', 'KB-1', ' ')).rejects.toThrow('Scannez ou saisissez')
    await expect(commands.deactivate('D1', 'KB-1', 'EXT', 'x')).rejects.toThrow('Indiquez pourquoi')
  })
})
