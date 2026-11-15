import { LOCATION_SAVE, LocationRepository } from '@/depot/locations/repository'
import { StockRepository } from '@/depot/stock/repository'
import { Outbox } from '@/offline/outbox'
import { stockDb } from '@/testing/stockDb'

describe('emplacements créés sur l’appareil', () => {
  it('crée un emplacement hors ligne, le retrouve par code-barres ou par code, et le rangement le trouve', async () => {
    const { db } = await stockDb()
    const locations = new LocationRepository(db)

    const id = await locations.save('D1', { code: ' C-01 ', barcode: 'LOC-C01', zone: 'C', aisle: '', rack: null })

    expect(await locations.find('D1', 'loc-c01')).toMatchObject({ id, code: 'C-01', zone: 'C', aisle: null, waiting: true })
    expect((await locations.find('D1', 'C-01'))?.id).toBe(id)
    expect((await new StockRepository(db).findLocation('D1', 'LOC-C01'))?.id).toBe(id)
    expect((await locations.list('D1', 'c')).map((row) => row.code)).toContain('C-01')
    expect(await locations.find('D2', 'C-01')).toBeNull()
  })

  it('modifie un emplacement servi avec son identifiant, et montre un refus du serveur', async () => {
    const { db } = await stockDb()
    const locations = new LocationRepository(db)
    await locations.save('D1', { code: 'A-01', zone: 'Z', status: 'temporary' }, 'L1')

    expect(await locations.find('D1', 'A-01')).toMatchObject({ id: 'L1', zone: 'Z', status: 'temporary', waiting: true })
    const outbox = new Outbox(db)
    const [operation] = await outbox.ofTypes(undefined, [LOCATION_SAVE], ['pending'])
    await outbox.record([{ operationId: operation.operationId, result: 'rejected', code: 'invalid', message: 'Ce code d’emplacement existe déjà dans ce dépôt.' }])
    expect((await locations.find('D1', 'A-01'))?.problem).toBe('Ce code d’emplacement existe déjà dans ce dépôt.')
  })

  it('exige un code', async () => {
    const { db } = await stockDb()
    await expect(new LocationRepository(db).save('D1', { code: ' ' })).rejects.toThrow('Indiquez le code')
  })
})
