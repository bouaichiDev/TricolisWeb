import { EntityCache } from '@/offline/cache'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { ReceptionCommands } from '../receptions/commands'
import { ReceptionRepository } from '../receptions/repository'

const intact = { presence: 'received', condition: 'intact', comment: null } as const

async function setup() {
  const db = openNodeDb()
  await migrate(db)
  const cache = new EntityCache(db)
  await db.transaction(async (tx) => {
    await cache.applyRows(tx, {
      receptions: [
        { id: 'R1', externalNumber: '45879', displayNumber: 'IKEA-45879', status: 'expected', customer: { code: 'ikea', name: 'IKEA' }, depotId: 'D1', expectedAt: '2026-10-31', closedAt: null, version: 1 },
        { id: 'R2', externalNumber: '11111', displayNumber: 'QOQA-11111', status: 'expected', customer: { code: 'qoqa', name: 'QoQa' }, depotId: 'D1', expectedAt: '2026-10-30', closedAt: null, version: 1 },
      ],
      receptionPackages: ['B-1', 'B-2', 'B-3'].map((barcode) => ({
        id: `P${barcode}`, receptionId: 'R1', barcode, reference: null, description: null, presence: 'expected', condition: 'unknown',
        status: 'pending', comment: null, checkedAt: null, version: 1,
      })),
    }, 'depot:D1')
  })
  const repository = new ReceptionRepository(db)
  const view = async () => (await repository.detail('R1'))!
  return { db, repository, commands: new ReceptionCommands(db), outbox: new Outbox(db), view }
}

describe('réceptions sur l’appareil', () => {
  it('recherche sans casse ni tiret, et compte les constats en attente', async () => {
    const { repository, commands, view } = await setup()
    const reception = await view()
    await commands.check(reception, repository.findByBarcode(reception, ' b-1 ')!, intact)

    const [found] = await repository.list('D1', 'ikea 45879')
    const shown = await view()

    expect(found.id).toBe('R1')
    expect(shown.progress).toMatchObject({ total: 3, received: 1, waiting: 1, conflicts: 0 })
    expect(shown.packages[0].local).toMatchObject({ kind: 'pending', proposed: intact })
    expect(shown.packages[0].presence).toBe('expected')
  })

  it('dit qu’un code ne fait pas partie de la réception', async () => {
    const { repository, view } = await setup()

    expect(repository.findByBarcode(await view(), 'F-1')).toBeNull()
  })

  it('enchaîne deux constats du même colis : le second dépend du premier, version suivante', async () => {
    const { repository, commands, outbox, view } = await setup()
    const first = await commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, intact)
    await commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, { presence: 'missing', condition: 'unknown', comment: null })

    const [, second] = await outbox.nextBatch(10)

    expect(second.dependsOn).toEqual([first])
    expect(second.entityVersion).toBe(2)
  })

  it('montre un conflit avec les deux valeurs, puis le tranche', async () => {
    const { repository, commands, outbox, view } = await setup()
    const id = await commands.check(await view(), repository.findByBarcode(await view(), 'B-2')!, intact)
    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Déjà constaté.', current: { presence: 'missing', version: 4 } }])

    const conflicted = (await view()).packages[1]
    expect(conflicted.local).toMatchObject({ kind: 'conflict', proposed: intact, server: { presence: 'missing' }, message: 'Déjà constaté.' })
    expect((await view()).progress.conflicts).toBe(1)

    await commands.keepServerValue(id)
    expect((await view()).packages[1].local).toBeNull()
  })

  it('un nouveau constat après conflit part sur la version serveur et tranche le conflit', async () => {
    const { repository, commands, outbox, view } = await setup()
    const id = await commands.check(await view(), repository.findByBarcode(await view(), 'B-2')!, intact)
    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', current: { presence: 'missing', version: 4 } }])

    await commands.check(await view(), (await view()).packages[1], intact)

    const [again] = await outbox.nextBatch(10)
    expect(again.entityVersion).toBe(4)
    expect(await outbox.counts()).toMatchObject({ pending: 1, conflict: 0, resolved: 1 })
  })

  it('exige un commentaire pour un colis abîmé, sans rien écrire', async () => {
    const { repository, commands, outbox, view } = await setup()

    await expect(commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, { presence: 'received', condition: 'damaged', comment: ' ' }))
      .rejects.toThrow('commentaire est obligatoire')
    expect(await outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('une photo dépend de son constat et attend son envoi', async () => {
    const { db, repository, commands, outbox, view } = await setup()
    const check = await commands.check(await view(), repository.findByBarcode(await view(), 'B-3')!,
      { presence: 'received', condition: 'damaged', comment: 'Carton enfoncé' }, { path: 'file:///p.jpg', sha256: 'c'.repeat(64) })

    const [, photo] = await outbox.nextBatch(10)

    expect(photo).toMatchObject({ type: 'reception.package.photo', dependsOn: [check], payload: { mediaSha256: 'c'.repeat(64) } })
    expect(await db.first('SELECT path, operation_id AS op FROM media')).toEqual({ path: 'file:///p.jpg', op: photo.operationId })
  })

  it('clôture sur la version vue, ou sans version derrière des constats en attente', async () => {
    const { repository, commands, outbox, view } = await setup()
    await commands.close(await view(), true)
    await commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, intact)
    await commands.close(await view(), true)

    const batch = (await outbox.nextBatch(10)).filter((operation) => operation.type === 'reception.close')

    expect(batch.map((operation) => operation.entityVersion)).toEqual([1, null])
  })
})
