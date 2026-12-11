import { FakeServer } from '@/offline/testing/fakeServer'
import type { OutgoingOperation } from '@/offline/transport'
import { driverSettings, fieldDevice } from '@/testing/fieldDevice'
import { tourLine } from '@/testing/toursDb'

/** Le serveur comme il juge : le premier chargement gagne, le suivant voit l'état réel. */
function server() {
  const fake = new FakeServer()
  fake.settings = driverSettings
  const preparation = new Map([['OSP1', 'prepared']])
  fake.judge = (operation: OutgoingOperation) => {
    if (operation.type !== 'tour.package.load') return null
    const id = String(operation.payload.servicePackageId)
    if (preparation.get(id) !== 'prepared') return { result: 'conflict', code: 'conflict', message: 'Ce colis est déjà chargé.', current: { preparation: preparation.get(id) } }
    preparation.set(id, 'loaded')
    return { result: 'accepted', data: { id, preparation: 'loaded', updatedAt: '2026-11-02T09:00:00Z' } }
  }
  fake.catalog.set('driver', {
    tours: [{ id: 'T1', number: 'T-MOI', date: '2026-11-02', depotId: 'D1', status: 'planned' }],
    tourPackages: [tourLine('OSP1', 'T1', 'B-1', { preparation: 'prepared' })],
  })
  return fake
}

const line = async (device: Awaited<ReturnType<typeof fieldDevice>>) => (await device.driver.repository.detail('T1'))!.lines[0]

describe('scénario : deux appareils sur le même colis', () => {
  it('le premier arrivé gagne ; l’autre voit le conflit et les deux valeurs, sans rien écraser ni perdre', async () => {
    const shared = server()
    const a = await fieldDevice(shared)
    const b = await fieldDevice(shared)
    await a.engine.run()
    await b.engine.run()
    a.network.online = false
    b.network.online = false

    // Chacun charge hors ligne, chacun se voit « en attente », ni l'un ni l'autre n'est confirmé.
    await a.driver.commands.load((await a.driver.repository.detail('T1'))!, await line(a))
    await b.driver.commands.load((await b.driver.repository.detail('T1'))!, await line(b))
    expect((await line(a)).local?.kind).toBe('pending')
    expect((await line(b)).local?.kind).toBe('pending')

    a.network.online = true
    await a.engine.run()
    b.network.online = true
    await b.engine.run()

    expect(shared.applied.filter((op) => op.type === 'tour.package.load')).toHaveLength(1)
    expect(await a.outbox.counts()).toMatchObject({ accepted: 1, conflict: 0 })
    expect(await b.outbox.counts()).toMatchObject({ accepted: 0, conflict: 1 })
    expect((await line(b)).local).toMatchObject({ kind: 'conflict', message: 'Ce colis est déjà chargé.', proposed: 'loaded', server: { preparation: 'loaded' } })

    // Aucune fusion automatique : l'agent tranche, depuis son écran ou « à traiter ».
    const [issue] = await b.issues.list()
    expect(issue).toMatchObject({ current: { preparation: 'loaded' }, payload: { status: 'loaded' }, context: { parcel: 'B-1', tour: 'T-MOI' } })
    await b.issues.dismiss(issue.operationId)
    expect((await line(b)).local).toBeNull()
    expect(await b.issues.list()).toEqual([])
    a.close()
    b.close()
  })

  it('les deux sur le même lot, réseau coupé en plein envoi : chaque opération reste unique au serveur', async () => {
    const shared = server()
    const a = await fieldDevice(shared)
    const b = await fieldDevice(shared)
    for (let i = 0; i < 50; i++) {
      await a.outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
      await b.outbox.enqueue(undefined, { type: 'device.heartbeat', payload: {} })
    }
    shared.partialCommit = 25

    await Promise.all([a.engine.run(), b.engine.run()])
    await Promise.all([a.engine.run(), b.engine.run()])

    expect(new Set(shared.applied.map((op) => op.operationId)).size).toBe(100)
    expect(shared.applied).toHaveLength(100)
    a.close()
    b.close()
  })
})
