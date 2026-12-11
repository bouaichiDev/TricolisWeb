import { receptionDb as setup } from '@/testing/receptionDb'

const intact = { presence: 'received', condition: 'intact', comment: null } as const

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

  it('exige la cause d’un colis abîmé, sans rien écrire', async () => {
    const { repository, commands, outbox, view } = await setup()

    await expect(commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, { presence: 'received', condition: 'damaged', comment: 'Coin' }))
      .rejects.toThrow('Choisissez la cause du dommage.')
    expect(await outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('envoie la cause avec un constat endommagé, jamais avec un autre', async () => {
    const { repository, commands, outbox, view } = await setup()
    await commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, { presence: 'received', condition: 'damaged', comment: null, causeCode: 'crushed' })
    await commands.check(await view(), repository.findByBarcode(await view(), 'B-2')!, { presence: 'received', condition: 'intact', comment: null, causeCode: 'crushed' })

    const [first, second] = await outbox.nextBatch(5)
    expect(first.payload).toMatchObject({ condition: 'damaged', causeCode: 'crushed' })
    expect(second.payload).not.toHaveProperty('causeCode')
  })

  it('une photo dépend de son constat et attend son envoi', async () => {
    const { db, repository, commands, outbox, view } = await setup()
    const check = await commands.check(await view(), repository.findByBarcode(await view(), 'B-3')!,
      { presence: 'received', condition: 'damaged', comment: 'Carton enfoncé', causeCode: 'crushed' }, { path: 'file:///p.jpg', sha256: 'c'.repeat(64) })

    const photo = (await db.first<{ operation_id: string; depends_on: string; payload: string }>("SELECT * FROM outbox WHERE type = 'reception.package.photo'"))!

    expect(JSON.parse(photo.depends_on)).toEqual([check])
    expect(JSON.parse(photo.payload)).toMatchObject({ mediaSha256: 'c'.repeat(64) })
    expect(await db.first('SELECT path, operation_id AS op FROM media')).toEqual({ path: 'file:///p.jpg', op: photo.operation_id })
    // La photo n'est pas encore envoyée : son opération ne part pas.
    expect((await outbox.nextBatch(10)).map((operation) => operation.operationId)).toEqual([check])
  })

  it('clôture sur la version vue, ou sans version derrière des constats en attente', async () => {
    const { repository, commands, outbox, view } = await setup()
    await commands.close(await view(), true)
    await commands.check(await view(), repository.findByBarcode(await view(), 'B-1')!, intact)
    await commands.close(await view(), true)

    const batch = (await outbox.nextBatch(10)).filter((operation) => operation.type === 'reception.close')

    expect(batch.map((operation) => operation.entityVersion)).toEqual([1, null])
    expect(batch[1].dependsOn).toHaveLength(1)
  })
})
