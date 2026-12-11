import { driverDb as setup } from '@/testing/driverDb'

const signature = { path: 'file:///sig.png', sha256: 's'.repeat(64) }
const photo = (n: number) => ({ path: `file:///p${n}.jpg`, sha256: String(n).repeat(64) })

describe('livraison à l’arrêt sur l’appareil', () => {
  it('arrive hors ligne : en attente, la livraison s’ouvre sans rien confirmer', async () => {
    const { delivery } = await setup()
    const stop = (await delivery.repository.stop('T1', 'S-T1'))!

    await delivery.commands.arrive(stop)
    const after = (await delivery.repository.stop('T1', 'S-T1'))!

    expect(after).toMatchObject({ waiting: 'arrive', status: 'pending', next: { arrive: false, complete: true, skip: true } })
  })

  it('livre un colis chargé, le montre en attente, et ne le confirme pas', async () => {
    const { delivery, outbox } = await setup()
    const stop = (await delivery.repository.stop('T1', 'S-T1'))!
    const line = stop.lines.find((entry) => entry.package.barcode === 'B-3')!

    await delivery.commands.deliver(stop, line, 'delivered', null)
    const shown = (await delivery.repository.stop('T1', 'S-T1'))!.lines.find((entry) => entry.package.barcode === 'B-3')!

    expect(shown).toMatchObject({ preparation: 'loaded', shown: 'delivered', local: { kind: 'pending' } })
    expect((await outbox.nextBatch(5))[0]).toMatchObject({ type: 'tour.package.deliver', payload: { servicePackageId: 'OSP3', status: 'delivered' } })
  })

  it('chronomètre une prestation : début et fin saisis sur l’appareil', async () => {
    const { delivery } = await setup()
    const stop = (await delivery.repository.stop('T1', 'S-T1'))!
    const montage = stop.services[1]

    await delivery.commands.startService(stop, montage)
    await delivery.commands.endService(stop, montage, [])
    const shown = (await delivery.repository.stop('T1', 'S-T1'))!.services[1]

    expect(shown.pendingStart).not.toBeNull()
    expect(shown.pendingEnd).not.toBeNull()
    expect(shown.status).toBe('planned')
  })

  it('exige un motif sans signature, l’information du signataire avec, et retient la preuve jusqu’à l’envoi de ses médias', async () => {
    const { delivery, outbox, db } = await setup()
    const stop = (await delivery.repository.stop('T1', 'S-T1'))!
    const service = stop.services[0]

    await expect(delivery.commands.proof(stop, service, { recipientName: 'Anne', signerInformed: true, photos: [] })).rejects.toThrow('motif')
    await expect(delivery.commands.proof(stop, service, { recipientName: 'Anne', signerInformed: false, signature, photos: [] })).rejects.toThrow('Informez')

    const id = await delivery.commands.proof(stop, service, { recipientName: 'Anne Dupont', signerInformed: true, signature, photos: [photo(1), photo(2)] })

    expect(await db.all('SELECT sha256 FROM media WHERE operation_id = ?', [id])).toHaveLength(3)
    expect(await outbox.nextBatch(5)).toEqual([])
    expect((await delivery.repository.stop('T1', 'S-T1'))!.services[0].proof).toBe('pending')
  })

  it('montre un arrêt refusé par le serveur', async () => {
    const { delivery, outbox } = await setup()
    const id = await delivery.commands.arrive((await delivery.repository.stop('T1', 'S-T1'))!)

    await outbox.record([{ operationId: id, result: 'rejected', code: 'invalid', message: 'Démarrez la tournée avant de faire avancer ses arrêts.' }])

    expect((await delivery.repository.stop('T1', 'S-T1'))!).toMatchObject({ waiting: null, refused: 'Démarrez la tournée avant de faire avancer ses arrêts.' })
  })

  it('termine l’arrêt après sa preuve : la fin attend que la preuve parte avec ses médias', async () => {
    const { delivery, outbox } = await setup()
    const stop = (await delivery.repository.stop('T1', 'S-T1'))!
    await delivery.commands.arrive(stop)
    const proof = await delivery.commands.proof(stop, stop.services[0], { recipientName: 'Anne', signerInformed: true, signature, photos: [] })

    const complete = await delivery.commands.complete((await delivery.repository.stop('T1', 'S-T1'))!)
    const batch = await outbox.nextBatch(10)

    expect(batch.map((operation) => operation.type)).toEqual(['tour.stop.arrive'])
    expect((await outbox.forTarget(undefined, { type: 'tour', id: 'T1' }, ['pending'])).find((operation) => operation.operationId === complete)!.payload).toBeDefined()
    expect(await outbox.dependenciesOf(complete)).toContain(proof)
  })

  it('n’offre plus rien à l’arrêt une fois sa fin saisie', async () => {
    const { delivery } = await setup()
    await delivery.commands.arrive((await delivery.repository.stop('T1', 'S-T1'))!)
    await delivery.commands.complete((await delivery.repository.stop('T1', 'S-T1'))!)

    expect((await delivery.repository.stop('T1', 'S-T1'))!).toMatchObject({ reached: false, waiting: 'complete' })
  })

  it('livre hors ligne un colis chargé hors ligne', async () => {
    const { commands, delivery, view } = await setup()
    await commands.load(await view(), (await view()).lines.find((line) => line.package.barcode === 'B-1')!)

    const line = (await delivery.repository.stop('T1', 'S-T1'))!.lines.find((entry) => entry.package.barcode === 'B-1')!

    expect(line.preparation).toBe('loaded')
  })

  it('reprend l’état « preuve enregistrée » servi par le serveur', async () => {
    const { db, delivery } = await setup()
    await db.run("UPDATE entities SET data = json_set(data, '$.services[0].proofRecorded', json('true')) WHERE type = 'tour_stop'")

    expect((await delivery.repository.stop('T1', 'S-T1'))!.services[0].proof).toBe('accepted')
  })

  it('termine une prestation avec le compte rendu par article et sa photo, retenue jusqu’à l’envoi de la photo', async () => {
    const { delivery, outbox, db } = await setup()
    const stop = (await delivery.repository.stop('T1', 'S-T1'))!
    await delivery.commands.startService(stop, stop.services[1])

    const id = await delivery.commands.endService(stop, stop.services[1], [
      { orderLineId: 'L1', done: 1, notDone: 0, missing: 0, damaged: 1, reason: 'Pied cassé' },
      { orderLineId: 'L2', done: 1, notDone: 0, missing: 0, damaged: 0, reason: null },
    ], [photo(7)])

    const end = (await db.first<{ payload: string }>('SELECT payload FROM outbox WHERE operation_id = ?', [id]))!
    expect(JSON.parse(end.payload)).toMatchObject({ orderServiceId: 'SV2', items: [{ orderLineId: 'L1', damaged: 1, reason: 'Pied cassé' }, { orderLineId: 'L2', done: 1 }], photoSha256s: ['7'.repeat(64)] })
    expect((await outbox.nextBatch(5)).map((operation) => operation.operationId)).not.toContain(id)
  })

  it('déclare une réclamation hors ligne, retenue jusqu’à l’envoi de ses photos, et la compte en attente', async () => {
    const { delivery, outbox } = await setup()
    const stop = (await delivery.repository.stop('T1', 'S-T1'))!

    const id = await delivery.commands.claim(stop, stop.services[1], { claimType: 'damaged', description: 'Porte rayée', orderLineId: 'L1', photos: [photo(8)] })

    expect((await outbox.nextBatch(5)).map((operation) => operation.operationId)).not.toContain(id)
    expect((await delivery.repository.stop('T1', 'S-T1'))!.services[1].pendingClaims).toBe(1)
    await expect(delivery.commands.claim(stop, stop.services[1], { claimType: 'damaged', description: ' ', photos: [] })).rejects.toThrow('Décrivez')
  })

  it('ne fait pas dépendre la fin de l’arrêt d’une réclamation', async () => {
    const { delivery, outbox } = await setup()
    const stop = (await delivery.repository.stop('T1', 'S-T1'))!
    const claim = await delivery.commands.claim(stop, stop.services[1], { claimType: 'damaged', description: 'Porte rayée', photos: [photo(9)] })

    const complete = await delivery.commands.complete((await delivery.repository.stop('T1', 'S-T1'))!)

    expect(await outbox.dependenciesOf(complete)).not.toContain(claim)
  })
})
