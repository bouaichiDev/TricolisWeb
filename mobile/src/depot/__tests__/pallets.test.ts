import { DepotStatsStore, type DepotStats } from '@/depot/dashboard/stats'
import { PalletCommands } from '@/depot/pallets/commands'
import { palletReference } from '@/depot/pallets/overlay'
import { PalletRepository } from '@/depot/pallets/repository'
import { PALLET_ADD, PALLET_CREATE, PALLET_STORE } from '@/depot/pallets/types'
import { EntityCache } from '@/offline/cache'
import { newUlid } from '@/offline/ids'
import { Outbox } from '@/offline/outbox'
import { stockDb } from '@/testing/stockDb'

describe('palettes sur l’appareil', () => {
  it('tire un ULID valide, dont la référence de palette est stable', () => {
    const id = newUlid(Date.UTC(2026, 10, 15))
    expect(id).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/)
    expect(palletReference(id)).toBe(`PAL-${id.slice(-8)}`)
  })

  it('crée une palette hors ligne, la charge et la place : tout se voit avant l’envoi, chaque geste attend le précédent', async () => {
    const { db } = await stockDb()
    const repository = new PalletRepository(db)
    const commands = new PalletCommands(db)

    const id = await commands.create('D1')
    let pallet = (await repository.detail('D1', id))!
    expect(pallet).toMatchObject({ reference: palletReference(id), local: true, packageIds: [], locationId: null })

    await commands.add(pallet, 'KB-1')
    pallet = (await repository.detail('D1', id))!
    await commands.store(pallet, { id: 'L1', depotId: 'D1', code: 'A-01', barcode: 'A-01', zone: null })
    pallet = (await repository.detail('D1', id))!

    expect(pallet).toMatchObject({ packageIds: ['KB-1'], locationId: 'L1', waiting: 3 })
    const operations = await new Outbox(db).ofTypes(undefined, [PALLET_CREATE, PALLET_ADD, PALLET_STORE], ['pending'])
    expect(operations.map((operation) => operation.type)).toEqual([PALLET_CREATE, PALLET_ADD, PALLET_STORE])
    expect(operations[2].payload).toMatchObject({ locationId: 'L1', expectedLocationId: null })
    expect((await repository.palletOf('D1', 'KB-1'))?.id).toBe(id)
  })

  it('montre la palette servie, et la retire de la liste dès son démontage en attente', async () => {
    const { db } = await stockDb()
    await db.transaction((tx) => new EntityCache(db).applyRows(tx, { pallets: [{ id: 'P1', reference: 'PAL-00000001', depotId: 'D1', status: 'active', locationId: null, locationCode: null, packageIds: [], weight: 0, volume: 0, overWeight: false, overVolume: false, version: 1 }] }, 'depot:D1'))
    const repository = new PalletRepository(db)

    expect((await repository.findByReference('D1', ' pal-00000001 '))?.id).toBe('P1')
    await new PalletCommands(db).dismantle((await repository.detail('D1', 'P1'))!)
    expect(await repository.list('D1')).toEqual([])
  })
})

describe('tableau de bord gardé sur l’appareil', () => {
  const stats = { depotId: 'D1', computedAt: '2026-11-15T17:40:00Z' } as DepotStats
  const memory = () => {
    const values = new Map<string, unknown>()
    return { get: async <T>(key: string) => (values.get(key) as T) ?? null, set: async (key: string, value: unknown) => { values.set(key, value) } }
  }

  it('garde le dernier tableau en ligne et le rend hors ligne, jamais comme direct', async () => {
    const settings = memory()
    let online = true
    const store = new DepotStatsStore(settings, async () => { if (!online) throw new Error('Réseau indisponible'); return stats })

    expect(await store.read('D1', 'today')).toEqual({ stats, live: true, error: null })
    online = false
    expect(await store.read('D1', 'today')).toEqual({ stats, live: false, error: 'Réseau indisponible' })
    expect(await store.read('D1', 'yesterday')).toEqual({ stats: null, live: false, error: 'Réseau indisponible' })
  })

  it('refuse un tableau d’un autre dépôt', async () => {
    const store = new DepotStatsStore(memory(), async () => stats)
    expect((await store.read('D2', 'today')).live).toBe(false)
  })
})
