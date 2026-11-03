import { FakeServer } from '@/offline/testing/fakeServer'
import { TransportError } from '@/offline/transport'
import { fieldDevice, timed } from '@/testing/fieldDevice'

/** Un générateur déterministe : le même scénario à chaque lancement. */
const seeded = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296
  return seed / 4294967296
}

const heartbeat = { type: 'device.heartbeat', payload: {} }

describe('scénario : réseau intermittent', () => {
  it('une coupure sur deux en moyenne, à chaque étape : tout finit par passer, une seule fois', async () => {
    const server = new FakeServer()
    server.catalog.set('driver', { tours: [{ id: 'T1', number: 'T-MOI' }] })
    const device = await fieldDevice(server)
    const written: string[] = []
    for (let i = 0; i < 500; i++) written.push(await device.outbox.enqueue(undefined, heartbeat))

    const random = seeded(42)
    let cuts = 0
    device.network.before = () => {
      if (random() < 0.5) {
        cuts++
        throw new TransportError('network', 'réseau coupé')
      }
    }
    device.network.after = (call) => {
      // Le serveur a répondu, mais la réponse se perd une fois sur trois : l'opération est appliquée, l'appareil ne le sait pas.
      if (call === 'push' && random() < 0.33) throw new TransportError('network', 'réponse perdue')
    }

    let passes = 0
    await timed('500 opérations sur un réseau intermittent', async () => {
      while ((await device.outbox.counts()).pending > 0 && passes < 200) {
        passes++
        await device.engine.run()
      }
    })

    expect(cuts).toBeGreaterThan(0)
    expect(passes).toBeLessThan(200)
    expect(server.applied.map((op) => op.operationId)).toEqual(written)
    expect(await device.outbox.counts()).toMatchObject({ pending: 0, accepted: 500, rejected: 0 })
    device.close()
  })
})

describe('scénario : coupure en milieu de lot', () => {
  it('la première moitié est validée au serveur, la réponse se perd : aucun doublon, tout converge', async () => {
    const server = new FakeServer()
    const device = await fieldDevice(server)
    const written: string[] = []
    for (let i = 0; i < 200; i++) written.push(await device.outbox.enqueue(undefined, heartbeat))
    server.partialCommit = 100

    const first = await device.engine.run()

    expect(first.error).toBe('network')
    expect(server.applied).toHaveLength(100)
    expect(await device.outbox.counts()).toMatchObject({ pending: 200, accepted: 0 })

    const second = await device.engine.run()

    expect(second).toMatchObject({ accepted: 200, error: null })
    expect(server.applied.map((op) => op.operationId)).toEqual(written)
    expect(await device.outbox.counts()).toMatchObject({ pending: 0, accepted: 200 })
    device.close()
  })

  it('une dépendance appliquée dans la moitié perdue reste reconnue au renvoi', async () => {
    const server = new FakeServer()
    const device = await fieldDevice(server)
    const parent = await device.outbox.enqueue(undefined, heartbeat)
    await device.outbox.enqueue(undefined, { ...heartbeat, dependsOn: [parent] })
    server.partialCommit = 1

    await device.engine.run()
    await device.engine.run()

    expect(server.applied).toHaveLength(2)
    expect(await device.outbox.counts()).toMatchObject({ accepted: 2, rejected: 0 })
    device.close()
  })

  it('un refus dans la première moitié est relu tel quel au renvoi', async () => {
    const server = new FakeServer()
    const device = await fieldDevice(server)
    const refused = await device.outbox.enqueue(undefined, heartbeat)
    await device.outbox.enqueue(undefined, heartbeat)
    server.rejectFor.add(refused)
    server.partialCommit = 1

    await device.engine.run()
    server.rejectFor.clear()
    await device.engine.run()

    expect(await device.outbox.counts()).toMatchObject({ accepted: 1, rejected: 1 })
    device.close()
  })
})
