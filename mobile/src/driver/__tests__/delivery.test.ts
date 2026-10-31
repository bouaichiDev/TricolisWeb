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
    await delivery.commands.endService(stop, montage, 1, null)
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
})
