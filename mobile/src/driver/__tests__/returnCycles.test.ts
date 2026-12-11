import { SyncEngine } from '@/offline/syncEngine'
import { FakeServer } from '@/offline/testing/fakeServer'
import { driverDb as setup } from '@/testing/driverDb'
import { tourLine } from '@/testing/toursDb'

type F = Awaited<ReturnType<typeof setup>>

const NO_STOP = { id: null, sequence: null, name: null, city: null }
const ok = { condition: 'ok', reason: null, photos: [] }
const codes = (lines: { package: { barcode: string | null } }[]) => lines.map((line) => line.package.barcode)
const truck = async (f: F, id = 'T2') => (await f.returns.repository.inventory(id))!
const find = async (f: F, barcode: string, id = 'T2') => (await truck(f, id)).lines.find((line) => line.package.barcode === barcode)!

/** Une tournée telle qu'une synchronisation la sert maintenant. */
const tour = (f: F, id: string, patch: Record<string, unknown>) =>
  f.db.run("UPDATE entities SET data = json_patch(data, ?) WHERE type = 'tour' AND id = ?", [JSON.stringify(patch), id])
/** Une ligne telle qu'une synchronisation la sert maintenant. */
const line = (f: F, id: string, patch: Record<string, unknown>) =>
  f.db.run("UPDATE entities SET data = json_patch(data, ?) WHERE type = 'tour_package' AND id = ?", [JSON.stringify(patch), id])
const replanned = (f: F, id: string, barcode: string, preparation: string) =>
  f.db.transaction((tx) => f.cache.applyRows(tx, { tourPackages: [tourLine(id, 'T2', barcode, { preparation, replanned: true, stop: NO_STOP, alsoOn: [] })] }, 'driver'))

describe('tournée en retour seul (`returnOnly`)', () => {
  it('un déchargement en attente survit au passage de la tournée en terminée, et part', async () => {
    const f = await setup()
    const id = await f.returns.commands.unload(await truck(f), await find(f, 'R-2'), ok)

    await tour(f, 'T2', { status: 'completed', returnOnly: true })

    const inventory = await truck(f)
    expect(inventory.tour).toMatchObject({ status: 'completed', returnOnly: true })
    expect(await find(f, 'R-2')).toMatchObject({ shown: 'unloaded', pending: true })
    const server = new FakeServer()
    await new SyncEngine({ db: f.db, transport: server, scopes: () => [] }).run()
    expect(server.applied.map((operation) => operation.operationId)).toEqual([id])
  })

  it('rien à livrer : un colis chargé est à retourner ; il se décharge, le retour se déclare', async () => {
    const f = await setup()
    await tour(f, 'T2', { status: 'completed', returnOnly: true, actualStartAt: null })

    const inventory = await truck(f)
    expect(inventory.groups.toDeliver).toEqual([])
    expect(codes(inventory.groups.toReturn)).toEqual(['R-1', 'R-2', 'R-3'])
    expect(codes(inventory.remaining)).toEqual(['R-1', 'R-2', 'R-3'])
    expect(f.returns.repository.find(inventory, 'R-1')).toMatchObject({ kind: 'ok' })
    await f.returns.commands.unload(inventory, inventory.groups.toReturn[0], ok)
    await expect(f.returns.commands.submit(await truck(f), 'Reste R-2 et R-3')).resolves.toEqual(expect.any(String))
  })

  it('n’a plus d’arrêt à montrer, quel que soit son statut ; les temps de prestation restent', async () => {
    const f = await setup()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourStops: [{ id: 'S-T1', tourId: 'T1', sequence: 1, status: 'pending', can: {}, address: {}, services: [{ id: 'SV', execution: { startedAt: '2026-10-31T09:00:00Z', durationMinutes: 10 } }] }] }, 'driver'))
    expect(await f.delivery.repository.stops('T1')).toHaveLength(1)

    await tour(f, 'T1', { returnOnly: true })

    expect(await f.delivery.repository.stops('T1')).toEqual([])
    expect(await f.delivery.repository.stop('T1', 'S-T1')).toBeNull()
    expect((await f.activities.repository.state()).services).toHaveLength(1)
  })
})

describe('colis replanifié, toujours dans ce camion', () => {
  it('reste dans l’inventaire, sans arrêt : à retourner, jamais à livrer, scanné et compté', async () => {
    const f = await setup()
    await replanned(f, 'OSP9', 'R-9', 'loaded')

    const inventory = await truck(f)
    expect(codes(inventory.groups.toDeliver)).toEqual(['R-1'])
    expect(codes(inventory.groups.toReturn)).toEqual(['R-2', 'R-3', 'R-9'])
    expect(codes(inventory.remaining)).toContain('R-9')
    expect(f.returns.repository.find(inventory, 'r-9')).toMatchObject({ kind: 'ok', line: { replanned: true } })
    await expect(f.returns.commands.submit(inventory, null)).rejects.toThrow('précisez le motif')
    expect((await f.repository.detail('T2'))!.lines.map((entry) => entry.package.barcode)).toContain('R-9')
    expect((await f.delivery.repository.stops('T1')).flatMap((stop) => stop.lines).map((entry) => entry.package.barcode)).not.toContain('R-9')
  })

  it('se décharge comme un autre', async () => {
    const f = await setup()
    await replanned(f, 'OSP9', 'R-9', 'refused')

    await f.returns.commands.unload(await truck(f), await find(f, 'R-9'), ok)

    expect((await truck(f)).groups.unloaded.map((entry) => entry.id)).toContain('OSP9')
  })
})

describe('pas de fin du déchargement avant le départ', () => {
  it('une tournée pas partie ne se déclare pas ; l’heure de départ ou le statut servi suffit', async () => {
    const f = await setup()
    expect(await truck(f, 'T1')).toMatchObject({ departed: false })
    await expect(f.returns.commands.submit(await truck(f, 'T1'), 'Reste tout')).rejects.toThrow('pas encore partie')
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })

    await tour(f, 'T1', { status: 'in_progress' })
    expect(await truck(f, 'T1')).toMatchObject({ departed: true })
    await tour(f, 'T1', { status: 'cancelled' })
    expect(await truck(f, 'T1')).toMatchObject({ departed: true })
    await tour(f, 'T1', { status: 'planned', actualStartAt: '2026-10-31T07:05:00Z' })
    expect(await truck(f, 'T1')).toMatchObject({ departed: true })
    expect(await truck(f)).toMatchObject({ departed: true })
  })

  it('un départ écrit sur l’appareil compte : il part avant la déclaration', async () => {
    const f = await setup()
    await f.commands.depart((await f.repository.detail('T1'))!, true, 'Colis manquant')

    expect(await truck(f, 'T1')).toMatchObject({ departed: true })
  })

  it('sans statuts servis (référentiel ancien), seule l’heure de départ le dit', async () => {
    const f = await setup()
    await f.db.run("UPDATE referentials SET data = json_remove(data, '$.settings.returns.departedTourStatuses', '$.settings.returns.terminalTourStatuses')")
    await tour(f, 'T1', { status: 'in_progress' })

    expect(await truck(f, 'T1')).toMatchObject({ departed: false })
    expect(await truck(f)).toMatchObject({ departed: true })
  })
})

describe('second cycle sur la tournée', () => {
  it('une opération acceptée ne retient un nouveau déchargement que tant que le serveur dit déchargé ou retourné', async () => {
    const f = await setup()
    const first = await f.returns.commands.unload(await truck(f), await find(f, 'R-2'), { condition: 'damaged', reason: 'Coin', photos: [] })
    const row = { preparation: 'unloaded', unloadCondition: 'damaged', unloadReason: 'Coin', updatedAt: '2026-10-31T18:00:00Z' }
    const stale = await find(f, 'R-2')
    await f.outbox.record([{ operationId: first, result: 'accepted', data: { ...stale, ...row } }])

    // Écran pas relu, puis relu : le serveur dit « déchargé », rien de nouveau.
    expect(await f.returns.commands.unload(await truck(f), stale, ok)).toBe(first)
    expect(await f.returns.commands.unload(await truck(f), await find(f, 'R-2'), ok)).toBe(first)
    await line(f, 'OSP22', { ...row, preparation: 'returned', updatedAt: '2026-10-31T19:00:00Z' })
    expect(await f.returns.commands.unload(await truck(f), await find(f, 'R-2'), ok)).toBe(first)

    // Re-préparé, rechargé : de nouveau dans le camion, sans l'état du cycle précédent.
    await line(f, 'OSP22', { preparation: 'loaded', unloadCondition: null, unloadReason: null, updatedAt: '2026-11-01T07:00:00Z' })
    const again = await find(f, 'R-2')
    expect(again).toMatchObject({ shown: 'loaded', unload: null })
    expect(codes((await truck(f)).groups.toDeliver)).toContain('R-2')
    const second = await f.returns.commands.unload(await truck(f), again, ok)

    expect(second).not.toBe(first)
    expect((await f.outbox.nextBatch(5)).map((operation) => operation.operationId)).toEqual([second])
  })
})

describe('l’état constaté au déchargement', () => {
  it('vient de la ligne du serveur : il survit à la purge de l’outbox', async () => {
    const f = await setup()
    await line(f, 'OSP26', { unloadCondition: 'damaged', unloadReason: 'Carton enfoncé' })

    const inventory = await truck(f)

    expect(codes(inventory.groups.exceptions)).toContain('R-6')
    expect(inventory.lines.find((entry) => entry.id === 'OSP26')).toMatchObject({ unloadCondition: 'damaged', unloadReason: 'Carton enfoncé', unload: null })
  })

  it('vient de l’opération tant qu’elle attend l’envoi', async () => {
    const f = await setup()
    await f.returns.commands.unload(await truck(f), await find(f, 'R-2'), { condition: 'damaged', reason: 'Coin', photos: [] })

    const inventory = await truck(f)

    expect(codes(inventory.groups.exceptions)).toContain('R-2')
    expect(await find(f, 'R-2')).toMatchObject({ unload: { kind: 'pending', condition: 'damaged', reason: 'Coin' } })
  })

  it('une réponse acceptée pas encore redescendue suffit', async () => {
    const f = await setup()
    const id = await f.returns.commands.unload(await truck(f), await find(f, 'R-2'), { condition: 'damaged', reason: 'Coin', photos: [] })
    await f.outbox.record([{ operationId: id, result: 'accepted', data: { ...(await find(f, 'R-2')), preparation: 'unloaded', unloadCondition: 'damaged', unloadReason: 'Coin', updatedAt: '2026-10-31T18:00:00Z' } }])

    expect(codes((await truck(f)).groups.exceptions)).toContain('R-2')
    expect(await find(f, 'R-2')).toMatchObject({ unloadCondition: 'damaged', unloadReason: 'Coin', unload: null })
  })
})
