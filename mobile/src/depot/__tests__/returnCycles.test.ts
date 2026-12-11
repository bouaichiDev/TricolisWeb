import { closeReport } from '@/depot/returns/reconcile'
import type { ReturnView } from '@/depot/returns/types'
import { depotReturnRows, depotReturnsDb as setup, returnLine } from '@/testing/depotReturnsDb'

type F = Awaited<ReturnType<typeof setup>>

const ok = { condition: 'ok', reason: null, locationCode: null, photos: [] }
const line = (view: ReturnView, barcode: string) => view.lineViews.find((entry) => entry.barcode === barcode)!
const CLOSED_AT = '2026-10-31T20:00:00Z'

/** Le retour T5, tel qu'une synchronisation le sert maintenant (la liste du dépôt entière). */
const serve = (f: F, patch: Record<string, unknown>) =>
  f.db.transaction((tx) => f.cache.applyRows(tx, { tourReturns: [{ ...depotReturnRows()[0], ...patch }, depotReturnRows()[1]] }, 'depot:D1'))

describe('clôture : le serveur dit si elle est possible (`closable`)', () => {
  it('ouvert à la clôture : aucun blocage', async () => {
    const f = await setup()
    expect(closeReport(await f.view())).toMatchObject({ blocked: null })
  })

  it('chauffeur pas déclaré, tournée partie : la clôture attend, rien n’est écrit', async () => {
    const f = await setup()
    expect(closeReport(await f.view('T6'))).toMatchObject({ blocked: 'driverNotDone' })
    await expect(f.commands.close(await f.view('T6'), 'R-9 manquant')).rejects.toThrow('Le chauffeur n’a pas déclaré la fin du déchargement')
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('tournée pas partie : dit pourquoi', async () => {
    const f = await setup()
    await serve(f, { closable: false, actualStartAt: null, tourStatus: 'planned', submittedAt: null })
    expect(closeReport(await f.view())).toMatchObject({ blocked: 'notDeparted' })
    await expect(f.commands.close(await f.view(), 'x')).rejects.toThrow('pas encore partie')
  })

  it('statut terminal sans déclaration : le serveur l’autorise, l’appareil suit', async () => {
    const f = await setup()
    await serve(f, { closable: true, submittedAt: null, tourStatus: 'completed' })
    expect(closeReport(await f.view())).toMatchObject({ blocked: null })
    await expect(f.commands.close(await f.view(), 'R-1, R-2 et R-3 introuvables')).resolves.toEqual(expect.any(String))
  })

  it('cache d’avant `closable` : rien n’est deviné, il faut synchroniser', async () => {
    const f = await setup()
    await serve(f, { closable: undefined })
    expect(closeReport(await f.view())).toMatchObject({ blocked: 'sync' })
    await expect(f.commands.close(await f.view(), 'x')).rejects.toThrow('Synchronisez')
  })
})

describe('retour clôturé encore servi : colis manquants', () => {
  const missing = { reconciledAt: CLOSED_AT, closable: false, lines: [
    returnLine('OSP51', 'R-1', 'unloaded', { unloadCondition: 'ok', unloadedAt: '2026-10-31T17:00:00Z', missing: true }),
    returnLine('OSP53', 'R-3', 'refused', { missing: true }),
    returnLine('OSP54', 'R-4', 'returned', { confirmedAt: '2026-10-31T18:00:00Z', confirmCondition: 'ok' }),
  ] }

  it('reste dans la liste tant que le serveur le sert, et en sort seulement quand il ne le sert plus', async () => {
    const f = await setup()
    await serve(f, missing)

    expect((await f.repository.list('D1')).map((entry) => entry.id)).toEqual(['T5', 'T6'])
    expect((await f.view())).toMatchObject({ step: 'closed', closedWithMissing: true })

    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourReturns: [depotReturnRows()[1]] }, 'depot:D1'))
    expect((await f.repository.list('D1')).map((entry) => entry.id)).toEqual(['T6'])
  })

  it('ne confirme que les colis manquants, jusqu’à ce qu’il n’en reste plus', async () => {
    const f = await setup()
    await serve(f, missing)
    const view = await f.view()

    expect(f.repository.find(view, 'R-3')).toMatchObject({ kind: 'ok' })
    const id = await f.commands.confirm(view, line(view, 'R-1'), ok)
    expect(await f.outbox.nextBatch(5)).toMatchObject([{ operationId: id, type: 'depot.return.confirm' }])

    const row = { ...missing, lines: [{ ...missing.lines[0], status: 'returned', missing: false, confirmedAt: '2026-11-01T08:00:00Z', confirmCondition: 'ok' }, { ...missing.lines[1], status: 'returned', missing: false, confirmedAt: '2026-11-01T08:00:00Z', confirmCondition: 'ok' }, missing.lines[2]] }
    await serve(f, row)
    expect(await f.view()).toMatchObject({ step: 'closed', closedWithMissing: false })
  })

  it('un retour clôturé sans manquant ne propose rien à confirmer', async () => {
    const f = await setup()
    await serve(f, { reconciledAt: CLOSED_AT, closable: false, lines: [returnLine('OSP53', 'R-3', 'refused')] })
    const view = await f.view()

    expect(f.repository.find(view, 'R-3')).toMatchObject({ kind: 'notExpected' })
    expect(view.closedWithMissing).toBe(false)
  })
})

describe('second cycle sur la tournée', () => {
  it('une confirmation acceptée ne retient une nouvelle confirmation que tant que le colis est retourné', async () => {
    const f = await setup()
    const view = await f.view()
    const stale = line(view, 'R-1')
    const first = await f.commands.confirm(view, stale, ok)
    const confirmedAt = '2026-10-31T19:00:00Z'
    const returned = { ...stale, status: 'returned', confirmedAt, confirmCondition: 'ok', local: undefined, group: undefined, discrepancies: undefined }
    await f.outbox.record([{ operationId: first, result: 'accepted', data: { ...depotReturnRows()[0], lines: [returned] } }])

    // Écran pas relu, puis relu : le serveur dit « retourné », rien de nouveau.
    expect(await f.commands.confirm(await f.view(), stale, ok)).toBe(first)
    expect(line(await f.view(), 'R-1')).toMatchObject({ group: 'confirmed', status: 'returned' })
    expect(await f.commands.confirm(await f.view(), line(await f.view(), 'R-1'), ok)).toBe(first)

    // Re-préparé, rechargé : le serveur sert encore les champs du cycle précédent sur la ligne « chargé ».
    const [row] = depotReturnRows()
    const others = row.lines.slice(1)
    const reloaded = returnLine('OSP51', 'R-1', 'loaded', { unloadCondition: 'ok', unloadedAt: '2026-10-31T17:00:00Z', confirmedAt, confirmCondition: 'ok', locationCode: 'A-01' })
    await serve(f, { lines: [reloaded, ...others] })
    const cycle = line(await f.view(), 'R-1')
    expect(cycle).toMatchObject({ group: 'toConfirm', confirmedAt: null, confirmCondition: null, unloadedAt: null, unloadCondition: null, locationCode: null })
    expect(f.repository.find(await f.view(), 'R-1')).toMatchObject({ kind: 'ok' })

    // Déchargé de nouveau : confirmation vidée, et la réponse du premier cycle ne la ressuscite pas.
    const unloaded = returnLine('OSP51', 'R-1', 'unloaded', { unloadCondition: 'damaged', unloadedAt: '2026-11-01T17:00:00Z' })
    await serve(f, { lines: [unloaded, ...others] })
    const back = line(await f.view(), 'R-1')
    expect(back).toMatchObject({ group: 'toConfirm', confirmedAt: null, unloadCondition: 'damaged' })

    const second = await f.commands.confirm(await f.view(), back, ok)
    expect(second).not.toBe(first)
    expect((await f.outbox.nextBatch(5)).map((operation) => operation.operationId)).toEqual([second])
  })

  it('rechargé, le colis se confirme de nouveau sans scan du chauffeur, et la réponse se voit avant la synchronisation', async () => {
    const f = await setup()
    const view = await f.view()
    const first = await f.commands.confirm(view, line(view, 'R-1'), ok)
    const confirmedAt = '2026-10-31T19:00:00Z'
    const stale = { unloadCondition: 'ok', unloadedAt: '2026-10-31T17:00:00Z', confirmedAt, confirmCondition: 'ok' }
    await f.outbox.record([{ operationId: first, result: 'accepted', data: { ...depotReturnRows()[0], lines: [returnLine('OSP51', 'R-1', 'returned', stale)] } }])
    const others = depotReturnRows()[0].lines.slice(1)
    await serve(f, { lines: [returnLine('OSP51', 'R-1', 'loaded', stale), ...others] })

    const second = await f.commands.confirm(await f.view(), line(await f.view(), 'R-1'), ok)
    expect(second).not.toBe(first)
    expect(line(await f.view(), 'R-1')).toMatchObject({ group: 'toConfirm', local: { kind: 'pending' } })

    const again = { unloadCondition: null, unloadedAt: null, confirmedAt: '2026-11-01T19:00:00Z', confirmCondition: 'ok' }
    await f.outbox.record([{ operationId: second, result: 'accepted', data: { ...depotReturnRows()[0], lines: [returnLine('OSP51', 'R-1', 'returned', again)] } }])
    expect(line(await f.view(), 'R-1')).toMatchObject({ status: 'returned', confirmedAt: '2026-11-01T19:00:00Z' })
    expect(await f.commands.confirm(await f.view(), line(await f.view(), 'R-1'), ok)).toBe(second)
  })

  it('une réponse d’avant la clôture ne ressuscite pas une confirmation effacée à la clôture', async () => {
    const f = await setup()
    const view = await f.view()
    const first = await f.commands.confirm(view, line(view, 'R-3'), ok)
    const answer = { ...depotReturnRows()[0], version: 2, lines: [{ ...line(view, 'R-3'), status: 'returned', confirmedAt: '2026-10-31T19:00:00Z', confirmCondition: 'ok' }] }
    await f.outbox.record([{ operationId: first, result: 'accepted', data: answer }])
    expect(line(await f.view(), 'R-3')).toMatchObject({ group: 'discrepancies', confirmedAt: '2026-10-31T19:00:00Z' })

    await serve(f, { version: 3, reconciledAt: CLOSED_AT, closable: false, lines: [returnLine('OSP53', 'R-3', 'loaded', { missing: true })] })

    expect(line(await f.view(), 'R-3')).toMatchObject({ group: 'toConfirm', confirmedAt: null, missing: true })
  })
})
