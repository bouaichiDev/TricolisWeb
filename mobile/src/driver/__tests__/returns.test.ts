import { driverDb as setup } from '@/testing/driverDb'

const photo = (n: number) => ({ path: `file:///r${n}.jpg`, sha256: String(n).repeat(64) })
const codes = (lines: { package: { barcode: string | null } }[]) => lines.map((line) => line.package.barcode)

async function truck(f: Awaited<ReturnType<typeof setup>>, id = 'T2') {
  return (await f.returns.repository.inventory(id))!
}

describe('inventaire du camion et retour au dépôt', () => {
  it('range les colis du camion par groupe, depuis le cache', async () => {
    const f = await setup()
    const inventory = await truck(f)

    expect(codes(inventory.groups.toDeliver)).toEqual(['R-1'])
    expect(codes(inventory.groups.toReturn)).toEqual(['R-2', 'R-3'])
    expect(codes(inventory.groups.exceptions)).toEqual(['R-5'])
    expect(codes(inventory.groups.unloaded)).toEqual(['R-6'])
    expect(codes(inventory.groups.returned)).toEqual(['R-7'])
    expect(inventory).toMatchObject({ delivered: 1, step: 'open', submitRefused: null })
    expect(codes(inventory.remaining)).toEqual(['R-1', 'R-2', 'R-3'])
  })

  it('recouvre l’inventaire des gestes en attente : livraison et déchargement, jamais confirmés', async () => {
    const f = await setup()
    const stop = (await f.delivery.repository.stop('T1', 'S-T1'))!
    await f.delivery.commands.deliver(stop, stop.lines.find((line) => line.package.barcode === 'B-3')!, 'refused', 'Client absent')
    const inventory = await truck(f)
    await f.returns.commands.unload(inventory, inventory.groups.toReturn[0], { condition: 'ok', reason: null, photos: [] })

    const t1 = await truck(f, 'T1')
    expect(t1.groups.toReturn[0]).toMatchObject({ preparation: 'refused', pending: true })
    const after = await truck(f)
    expect(after.groups.unloaded.find((line) => line.package.barcode === 'R-2')).toMatchObject({ shown: 'unloaded', pending: true, unload: { kind: 'pending', condition: 'ok' } })
    expect(codes(after.remaining)).toEqual(['R-1', 'R-3'])
  })

  it('décharge un colis endommagé : motif exigé, une seule opération, retenue jusqu’à l’envoi de ses photos', async () => {
    const f = await setup()
    const inventory = await truck(f)
    const line = inventory.groups.toReturn[0]

    await expect(f.returns.commands.unload(inventory, line, { condition: 'damaged', reason: ' ', photos: [] })).rejects.toThrow('Précisez le motif')
    const id = await f.returns.commands.unload(inventory, line, { condition: 'damaged', reason: ' Carton enfoncé ', photos: [photo(1), photo(2)] })

    expect(await f.db.all('SELECT sha256 FROM media WHERE operation_id = ?', [id])).toHaveLength(2)
    expect(await f.outbox.nextBatch(5)).toEqual([])
    const [operation] = await f.outbox.forTarget(undefined, { type: 'tour', id: 'T2' }, ['pending'])
    expect(operation).toMatchObject({ type: 'tour.package.unload', payload: { tourId: 'T2', servicePackageId: 'OSP22', condition: 'damaged', reason: 'Carton enfoncé', photoSha256s: ['1'.repeat(64), '2'.repeat(64)] } })
    expect(codes((await truck(f)).groups.exceptions)).toEqual(['R-2', 'R-5'])
  })

  it('ne double jamais un déchargement, et ne décharge ni un colis livré ni un colis inconnu', async () => {
    const f = await setup()
    const inventory = await truck(f)
    const first = await f.returns.commands.unload(inventory, inventory.groups.toDeliver[0], { condition: 'ok', reason: null, photos: [] })

    // Écran pas encore relu (double appui) : même opération.
    expect(await f.returns.commands.unload(inventory, inventory.groups.toDeliver[0], { condition: 'ok', reason: null, photos: [] })).toBe(first)
    expect(await f.outbox.counts()).toMatchObject({ pending: 1 })

    const after = await truck(f)
    expect(f.returns.repository.find(after, 'r-1')).toMatchObject({ kind: 'already' })
    expect(f.returns.repository.find(after, 'R-6')).toMatchObject({ kind: 'already' })
    expect(f.returns.repository.find(after, 'R-4')).toMatchObject({ kind: 'notInTruck' })
    expect(f.returns.repository.find(after, 'ZZZ')).toEqual({ kind: 'unknown' })
    expect(f.returns.repository.find(after, 'r-3')).toMatchObject({ kind: 'ok', line: { id: 'OSP23' } })
    await expect(f.returns.commands.unload(after, after.lines.find((line) => line.package.barcode === 'R-4')!, { condition: 'ok', reason: null, photos: [] })).rejects.toThrow('pas dans le camion')
    expect(await f.outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('termine le déchargement après les déchargements en attente, motif exigé s’il reste des colis', async () => {
    const f = await setup()
    const inventory = await truck(f)
    const unload = await f.returns.commands.unload(inventory, inventory.groups.toReturn[0], { condition: 'ok', reason: null, photos: [photo(3)] })

    await expect(f.returns.commands.submit(await truck(f), '  ')).rejects.toThrow('précisez le motif')
    const submit = await f.returns.commands.submit(await truck(f), 'R-1 et R-3 gardés pour demain')

    expect(await f.outbox.dependenciesOf(submit)).toEqual([unload])
    // Le déchargement attend sa photo : la fin du déchargement attend avec lui.
    expect(await f.outbox.nextBatch(5)).toEqual([])
    expect(await f.returns.commands.submit(await truck(f), 'encore')).toBe(submit)
    expect((await truck(f)).step).toBe('pending')
  })

  it('suit le retour : déclaré au serveur, puis clôturé par le dépôt', async () => {
    const f = await setup()
    await f.db.run("UPDATE entities SET data = json_set(data, '$.preparation', 'unloaded') WHERE type = 'tour_package' AND json_extract(data, '$.tourId') = 'T2' AND json_extract(data, '$.preparation') IN ('loaded', 'refused', 'not_delivered')")
    const submit = await f.returns.commands.submit(await truck(f), null)

    await f.outbox.record([{ operationId: submit, result: 'accepted', data: { id: 'T2', return: { submittedAt: '2026-10-31T18:00:00Z', reconciledAt: null } } }])
    expect((await truck(f)).step).toBe('submitted')

    await f.db.run("UPDATE entities SET data = json_set(data, '$.return', json('{\"submittedAt\":\"2026-10-31T18:00:00Z\",\"reconciledAt\":\"2026-10-31T18:30:00Z\"}')) WHERE type = 'tour' AND id = 'T2'")
    expect((await truck(f)).step).toBe('closed')
  })

  it('montre un déchargement refusé par le serveur, le colis reste dans son groupe et se redécharge', async () => {
    const f = await setup()
    const inventory = await truck(f)
    const id = await f.returns.commands.unload(inventory, inventory.groups.toDeliver[0], { condition: 'ok', reason: null, photos: [] })

    await f.outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Ce colis a été livré : il ne se décharge pas.' }])
    const after = await truck(f)

    expect(after.groups.toDeliver[0]).toMatchObject({ shown: 'loaded', pending: false, unload: { kind: 'refused', message: 'Ce colis a été livré : il ne se décharge pas.' } })
    const again = await f.returns.commands.unload(after, after.groups.toDeliver[0], { condition: 'ok', reason: null, photos: [] })
    expect(again).not.toBe(id)
    expect((await f.outbox.counts()).resolved).toBe(1)
  })

  it('montre une fin du déchargement refusée, à refaire', async () => {
    const f = await setup()
    const submit = await f.returns.commands.submit(await truck(f), 'Reste R-1')

    await f.outbox.record([{ operationId: submit, result: 'rejected', code: 'invalid', message: 'Précisez le motif.' }])

    expect(await truck(f)).toMatchObject({ step: 'open', submitRefused: 'Précisez le motif.' })
  })

  it('lit tous les codes dans les réglages servis : un autre code « déchargé » ou « endommagé » fonctionne', async () => {
    const f = await setup()
    await f.db.run(`UPDATE referentials SET data = json_set(data, '$.settings.returns.unloaded', 'au_quai', '$.settings.returns.conditions',
      json('[{"code":"abime","label":"Abîmé","requiresReason":true},{"code":"intact","label":"Intact","requiresReason":false}]'))`)
    await f.db.run("UPDATE entities SET data = json_set(data, '$.preparation', 'au_quai') WHERE type = 'tour_package' AND id = 'OSP26'")
    const inventory = await truck(f)

    expect(codes(inventory.groups.unloaded)).toEqual(['R-6'])
    await expect(f.returns.commands.unload(inventory, inventory.groups.toReturn[0], { condition: 'damaged', reason: 'x', photos: [] })).rejects.toThrow('l’état')
    await f.returns.commands.unload(inventory, inventory.groups.toReturn[0], { condition: 'abime', reason: 'Coin écrasé', photos: [] })

    expect((await truck(f)).groups.exceptions.find((line) => line.package.barcode === 'R-2')).toMatchObject({ shown: 'au_quai' })
  })

  it('sans réglages du retour (référentiel ancien), rien ne se décharge', async () => {
    const f = await setup()
    await f.db.run("UPDATE referentials SET data = json_remove(data, '$.settings.returns')")
    const inventory = await truck(f)

    expect(inventory.codes.known).toBe(false)
    expect(f.returns.repository.find(inventory, 'R-2')).toMatchObject({ kind: 'notInTruck' })
  })
})
