import { EntityCache } from '@/offline/cache'
import { receptionDb as setup } from '@/testing/receptionDb'

const intact = { presence: 'received', condition: 'intact', comment: null } as const
const damaged = { presence: 'received', condition: 'damaged', comment: 'Carton enfoncé', causeCode: 'crushed' } as const

describe('réceptions : reprises après la relecture de la phase 2', () => {
  it('montre ce que le serveur a accepté tant que les changements ne sont pas redescendus', async () => {
    const { repository, commands, outbox, view } = await setup()
    const id = await commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, intact)

    await outbox.record([{ operationId: id, result: 'accepted', version: 2, data: { id: 'PB-1', presence: 'received', condition: 'intact', status: 'checked', checkedAt: '2026-10-31T10:00:00Z', version: 2 } }])

    const shown = (await view()).packages[0]
    expect(shown).toMatchObject({ presence: 'received', version: 2, local: null })

    await commands.check(await view(), shown, damaged)
    expect((await outbox.nextBatch(5))[0].entityVersion).toBe(2)
  })

  it('prévoit la version d’un constat enchaîné après un constat identique à l’état serveur', async () => {
    const { db, repository, commands, outbox, view } = await setup()
    await db.transaction((tx) => new EntityCache(db).applyRows(tx, { receptionPackages: [{
      id: 'PB-1', receptionId: 'R1', barcode: 'B-1', reference: null, description: null, presence: 'received', condition: 'intact',
      status: 'checked', comment: null, checkedAt: '2026-10-31T09:00:00Z', version: 3,
    }] }, 'depot:D1'))

    await commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, intact)
    await commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, damaged)

    expect((await outbox.nextBatch(5)).map((operation) => operation.entityVersion)).toEqual([3, 3])
  })

  it('montre dans le conflit le dernier constat de l’agent, rejeté parce qu’il en dépendait', async () => {
    const { repository, commands, outbox, view } = await setup()
    const first = await commands.check(await view(), repository.findByBarcode(await view(), 'B-2')!, intact)
    await commands.check(await view(), repository.findByBarcode(await view(), 'B-2')!, damaged)

    await outbox.record([{ operationId: first, result: 'conflict', code: 'conflict', current: { presence: 'missing', version: 4 } }])

    expect((await view()).packages[1].local).toMatchObject({ kind: 'conflict', operationId: first, proposed: damaged })
  })

  it('une clôture en attente ferme la réception à l’écran ; en conflit, elle se montre et se tranche', async () => {
    const { commands, outbox, view } = await setup()
    const close = await commands.close(await view(), true)
    expect((await view()).closing).toBe(true)

    await outbox.record([{ operationId: close, result: 'conflict', code: 'conflict', message: 'Cette réception a changé depuis votre décision.', current: { status: 'in_progress', version: 3 } }])

    const conflicted = await view()
    expect(conflicted.closing).toBe(false)
    expect(conflicted.closeConflict).toMatchObject({ operationId: close, server: { status: 'in_progress' } })

    await commands.keepServerValue(close)
    expect((await view()).closeConflict).toBeNull()
  })

  it('une clôture acceptée se voit avant que les changements redescendent', async () => {
    const { commands, outbox, view } = await setup()
    const close = await commands.close(await view(), true)

    await outbox.record([{ operationId: close, result: 'accepted', version: 2, data: { id: 'R1', status: 'partial', closedAt: '2026-10-31T11:00:00Z', version: 2 } }])

    expect(await view()).toMatchObject({ status: 'partial', closedAt: '2026-10-31T11:00:00Z', closing: false })
  })
})
