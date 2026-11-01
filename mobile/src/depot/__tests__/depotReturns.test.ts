import { closeReport } from '@/depot/returns/reconcile'
import type { ReturnView } from '@/depot/returns/types'
import { depotReturnRows, depotReturnsDb as setup } from '@/testing/depotReturnsDb'

const photo = (n: number) => ({ path: `file:///c${n}.jpg`, sha256: String(n).repeat(64) })
const ok = { condition: 'ok', reason: null, locationCode: null, photos: [] }
const codes = (lines: { barcode: string | null }[]) => lines.map((line) => line.barcode)
const line = (view: ReturnView, barcode: string) => view.lineViews.find((entry) => entry.barcode === barcode)!

describe('retours de tournée au dépôt', () => {
  it('liste les retours ouverts du dépôt choisi, avec leurs colis par groupe', async () => {
    const f = await setup()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourReturns: [{ ...depotReturnRows()[1], id: 'T9', tourNumber: 'T-AILLEURS' }] }, 'depot:D2'))

    const list = await f.repository.list('D1')
    expect(list.map((entry) => entry.tourNumber)).toEqual(['T-RETOUR', 'T-ENCOURS'])
    expect(list[0]).toMatchObject({ depotId: 'D1', step: 'open', closeRefused: null, progress: { expected: 5, unloaded: 4, confirmed: 2, waiting: 0, discrepancies: 1 } })
    expect(codes(list[0].groups.toConfirm)).toEqual(['R-1', 'R-2', 'R-3'])
    expect(codes(list[0].groups.confirmed)).toEqual(['R-4'])
    expect(list[0].groups.discrepancies[0]).toMatchObject({ barcode: 'R-5', discrepancies: ['conditionMismatch'] })
    expect((await f.repository.detail('T9'))?.depotId).toBe('D2')
  })

  it('remplace la liste à chaque synchronisation : un retour clôturé en sort', async () => {
    const f = await setup()

    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourReturns: [depotReturnRows()[1]] }, 'depot:D1'))
    expect((await f.repository.list('D1')).map((entry) => entry.id)).toEqual(['T6'])
    expect(await f.repository.detail('T5')).toBeNull()

    // Compte sans la permission : liste vide servie.
    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourReturns: [] }, 'depot:D1'))
    expect(await f.repository.list('D1')).toEqual([])
  })

  it('confirme un colis endommagé : motif exigé, une seule opération, retenue jusqu’à l’envoi de ses photos', async () => {
    const f = await setup()
    const view = await f.view()

    await expect(f.commands.confirm(view, line(view, 'R-2'), { ...ok, condition: 'damaged', reason: '  ' })).rejects.toThrow('Précisez le motif')
    const id = await f.commands.confirm(view, line(view, 'R-2'), { condition: 'damaged', reason: ' Coin enfoncé ', locationCode: 'loc-a01', photos: [photo(1), photo(2)] })

    expect(await f.db.all('SELECT sha256 FROM media WHERE operation_id = ?', [id])).toHaveLength(2)
    expect(await f.outbox.nextBatch(5)).toEqual([])
    const [operation] = await f.outbox.forTarget(undefined, { type: 'tour', id: 'T5' }, ['pending'])
    expect(operation).toMatchObject({
      type: 'depot.return.confirm',
      payload: { tourId: 'T5', servicePackageId: 'OSP52', condition: 'damaged', reason: 'Coin enfoncé', locationCode: 'A-01', photoSha256s: ['1'.repeat(64), '2'.repeat(64)] },
    })
  })

  it('recouvre sans jamais confirmer : en attente d’envoi, puis accepté, ou refusé avec le message du serveur', async () => {
    const f = await setup()
    const first = await f.commands.confirm(await f.view(), line(await f.view(), 'R-1'), ok)
    const pending = await f.view()
    expect(line(pending, 'R-1')).toMatchObject({ group: 'toConfirm', local: { kind: 'pending', condition: 'ok' } })
    expect(pending.progress).toMatchObject({ confirmed: 2, waiting: 1 })

    const second = await f.commands.confirm(pending, line(pending, 'R-2'), ok)
    const answer = { ...depotReturnRows()[0], lines: [{ ...line(pending, 'R-1'), confirmedAt: '2026-10-31T19:00:00Z', confirmCondition: 'ok', status: 'returned' }] }
    await f.outbox.record([
      { operationId: first, result: 'accepted', data: answer },
      { operationId: second, result: 'conflict', code: 'conflict', message: 'Ce colis a été livré : il ne se confirme pas.' },
    ])

    const after = await f.view()
    expect(line(after, 'R-1')).toMatchObject({ group: 'confirmed', local: null })
    expect(line(after, 'R-2')).toMatchObject({ group: 'toConfirm', local: { kind: 'refused', message: 'Ce colis a été livré : il ne se confirme pas.' } })
  })

  it('ne double jamais une confirmation, et signale ce qui ne se confirme pas', async () => {
    const f = await setup()
    const view = await f.view()
    const first = await f.commands.confirm(view, line(view, 'R-1'), ok)

    // Écran pas encore relu (double appui) : même opération.
    expect(await f.commands.confirm(view, line(view, 'R-1'), ok)).toBe(first)
    expect(await f.outbox.counts()).toMatchObject({ pending: 1 })

    const after = await f.view()
    expect(f.repository.find(after, 'r-1')).toMatchObject({ kind: 'already' })
    expect(f.repository.find(after, 'R-4')).toMatchObject({ kind: 'already' })
    expect(f.repository.find(after, 'ZZZ')).toEqual({ kind: 'unknown' })
    expect(f.repository.find(after, ' r-3 ')).toMatchObject({ kind: 'ok', line: { servicePackageId: 'OSP53' } })
    expect(await f.repository.elsewhere('D1', 'R-9', 'T5')).toEqual(['T-ENCOURS'])
    await expect(f.commands.confirm(after, line(after, 'R-4'), ok)).rejects.toThrow('déjà confirmé')
  })

  it('refuse sur l’appareil un emplacement inconnu du dépôt, sans rien écrire', async () => {
    const f = await setup()
    const view = await f.view()

    await expect(f.commands.confirm(view, line(view, 'R-1'), { ...ok, locationCode: 'Z-99' })).rejects.toThrow('L’emplacement Z-99 n’existe pas dans ce dépôt')
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })

    // Sans emplacements en cache, le serveur vérifiera.
    await f.db.run("DELETE FROM entities WHERE type = 'stock_location'")
    await f.commands.confirm(view, line(view, 'R-1'), { ...ok, locationCode: ' Z-99 ' })
    expect((await f.outbox.nextBatch(1))[0].payload.locationCode).toBe('Z-99')
  })

  it('calcule les écarts de la clôture en comptant les confirmations en attente', async () => {
    const f = await setup()
    await f.commands.confirm(await f.view(), line(await f.view(), 'R-2'), { ...ok, condition: 'damaged', reason: 'Coin enfoncé' })
    await f.commands.confirm(await f.view(), line(await f.view(), 'R-3'), ok)

    const report = closeReport(await f.view())
    expect(codes(report.missing)).toEqual(['R-1'])
    expect(codes(report.conditionMismatch)).toEqual(['R-5', 'R-2'])
    expect(codes(report.notScanned)).toEqual(['R-3'])
    expect(report).toMatchObject({ waiting: 2, blocked: null })
  })

  it('clôture après les confirmations en attente, motif exigé si des colis manquent', async () => {
    const f = await setup()
    const confirm = await f.commands.confirm(await f.view(), line(await f.view(), 'R-1'), ok)

    await expect(f.commands.close(await f.view(), ' ')).rejects.toThrow('Des colis attendus ne sont pas confirmés')
    const close = await f.commands.close(await f.view(), 'R-2 et R-3 introuvables')

    expect(await f.outbox.dependenciesOf(close)).toEqual([confirm])
    expect((await f.outbox.nextBatch(5)).map((operation) => operation.payload)).toEqual([
      expect.objectContaining({ servicePackageId: 'OSP51' }), { tourId: 'T5', reason: 'R-2 et R-3 introuvables' },
    ])
    expect(await f.commands.close(await f.view(), 'encore')).toBe(close)
    const closing = await f.view()
    expect(closing.step).toBe('closing')
    await expect(f.commands.confirm(closing, line(closing, 'R-2'), ok)).rejects.toThrow('La clôture de ce retour attend l’envoi')
  })

  it('attend la déclaration du chauffeur d’une tournée encore partie', async () => {
    const f = await setup()

    await expect(f.commands.close(await f.view('T6'), 'R-9 manquant')).rejects.toThrow('Le chauffeur n’a pas déclaré la fin du déchargement')
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('suit la clôture : refusée avec le message du serveur, puis acceptée — le retour quitte la liste quand le serveur ne le sert plus', async () => {
    const f = await setup()
    const all = async () => {
      const view = await f.view()
      for (const entry of view.groups.toConfirm) await f.commands.confirm(await f.view(), line(await f.view(), entry.barcode!), ok)
    }
    await all()
    const refused = await f.commands.close(await f.view(), null)
    await f.outbox.record([{ operationId: refused, result: 'rejected', code: 'invalid', message: 'Précisez le motif.' }])
    expect(await f.view()).toMatchObject({ step: 'open', closeRefused: 'Précisez le motif.' })

    const close = await f.commands.close(await f.view(), null)
    await f.outbox.record([{ operationId: close, result: 'accepted', data: { ...depotReturnRows()[0], reconciledAt: '2026-10-31T20:00:00Z' } }])
    expect((await f.view()).step).toBe('closed')
    expect((await f.repository.list('D1')).map((entry) => entry.id)).toEqual(['T5', 'T6'])
    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourReturns: [depotReturnRows()[1]] }, 'depot:D1'))
    expect((await f.repository.list('D1')).map((entry) => entry.id)).toEqual(['T6'])
  })

  it('lit les états et les codes dans les référentiels, jamais en dur', async () => {
    const f = await setup()
    const settings = { departure: { target: 'parti' }, returns: { returnable: ['refused'], unloaded: 'decharge', returned: 'rentre', conditions: [{ code: 'abime', label: 'Abîmé', requiresReason: true }] } }
    await f.db.run("UPDATE referentials SET data = json_set(data, '$.settings', json(?))", [JSON.stringify(settings)])

    const view = await f.view()
    expect(codes(view.groups.toConfirm)).toEqual(['R-1', 'R-2', 'R-3'])
    expect(f.repository.find(view, 'R-1')).toMatchObject({ kind: 'notExpected' })
    await expect(f.commands.confirm(view, line(view, 'R-3'), ok)).rejects.toThrow('Choisissez l’état du colis.')
    await expect(f.commands.confirm(view, line(view, 'R-3'), { ...ok, condition: 'abime' })).rejects.toThrow('obligatoire pour « Abîmé »')
    expect(closeReport(view)).toMatchObject({ blocked: null })
    await f.db.run("UPDATE referentials SET data = json_remove(data, '$.settings.returns')")
    expect(f.repository.find(await f.view(), 'R-3')).toMatchObject({ kind: 'notExpected' })
  })
})
