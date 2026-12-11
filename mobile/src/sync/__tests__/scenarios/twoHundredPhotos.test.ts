import { randomBytes } from 'node:crypto'

import { FakeServer } from '@/offline/testing/fakeServer'
import { TransportError } from '@/offline/transport'
import { fieldDevice, timed } from '@/testing/fieldDevice'

const SCOPE = 'depot:D1'
const TOTAL = 200

function catalog() {
  return {
    receptions: [{ id: 'R1', externalNumber: '1', displayNumber: 'IKEA-1', status: 'expected', customer: { code: 'ikea', name: 'IKEA' }, depotId: 'D1', expectedAt: null, closedAt: null, version: 1 }],
    receptionPackages: Array.from({ length: TOTAL }, (_, i) => ({ id: `P${i}`, receptionId: 'R1', barcode: `RB-${i}`, reference: null, description: null, presence: 'expected', condition: 'unknown', status: 'pending', comment: null, checkedAt: null, version: 1 })),
  }
}

describe('scénario : 200 photos', () => {
  it('pannes partielles et redémarrage : chacune est envoyée puis effacée une seule fois, l’illisible est gardée et visible', async () => {
    const server = new FakeServer()
    server.catalog.set(SCOPE, catalog())
    let device = await fieldDevice(server, { scopes: [SCOPE] })
    await device.engine.run()
    device.network.online = false

    // 200 constats, chacun avec sa photo chiffrée : commandes et coffre réels.
    const shas: string[] = []
    await timed('200 photos de 64 Ko chiffrées et rangées, constats écrits', async () => {
      for (let i = 0; i < TOTAL; i++) {
        const reception = (await device.receptions.repository.detail('R1'))!
        const source = `camera/${i}.jpg`
        device.disk.files.set(source, new Uint8Array(randomBytes(64 * 1024)))
        const photo = await device.secure.keep(source, 'jpg')
        shas.push(photo.sha256)
        await device.receptions.commands.check(reception, reception.packages.find((pkg) => pkg.id === `P${i}`)!, { presence: 'received', condition: 'intact', comment: null }, photo)
      }
    })
    expect(await device.outbox.counts()).toMatchObject({ pending: TOTAL * 2 })
    expect([...device.disk.files.keys()].some((path) => path.startsWith('camera/'))).toBe(false)

    // Une coupure au 60e envoi : les constats dont la photo est passée partent, aucun sans la sienne.
    device.network.online = true
    let uploads = 0
    device.network.before = (call) => {
      if (call === 'media' && ++uploads === 60) throw new TransportError('network', 'coupure')
    }
    expect((await device.engine.run()).retried).toBeGreaterThan(0)
    expect(server.operationsSeenWithoutMedia).toEqual([])
    expect(server.mediaUploads.size).toBe(59)

    // L'application redémarre. Un fichier s'est altéré ; un autre est refusé deux fois par le serveur (tronqué en route).
    device = await device.restart()
    const corrupt = shas[100]
    const file = `docs/media/${corrupt}.jpg.enc`
    device.disk.files.get(file)![40] ^= 1
    const refused = shas[120]
    server.refuseMedia.add(refused)

    const report = await timed('reprise : 140 médias, puis les opérations', () => device.engine.run())
    expect(report.error).toBeNull()
    expect(report.retried).toBeGreaterThan(0)
    expect(await device.media.pending()).toHaveLength(1)

    server.refuseMedia.delete(refused)
    await device.engine.run()
    await device.engine.run()

    // Aucune en double, aucune perdue : 199 envoyées une fois et effacées une fois ; l'altérée gardée.
    const sent = shas.filter((sha) => sha !== corrupt)
    expect(sent.every((sha) => server.mediaUploads.get(sha) === 1)).toBe(true)
    expect(server.mediaUploads.has(corrupt)).toBe(false)
    expect(server.operationsSeenWithoutMedia).toEqual([])
    expect(new Set(device.disk.deleted).size).toBe(device.disk.deleted.length)
    expect(device.disk.deleted.sort()).toEqual(sent.map((sha) => `docs/media/${sha}.jpg.enc`).sort())
    expect(device.disk.files.has(file)).toBe(true)
    expect([...device.disk.files.keys()].some((path) => path.startsWith('cache/upload/'))).toBe(false)

    // Le constat du colis de la photo altérée est accepté ; seule la photo reste à traiter, visible et lisible.
    expect(await device.outbox.counts()).toMatchObject({ pending: 0, accepted: TOTAL * 2 - 1, rejected: 1 })
    expect(new Set(server.applied.map((op) => op.operationId)).size).toBe(server.applied.length)
    const issues = await device.issues.list()
    expect(issues).toHaveLength(1)
    expect(issues[0]).toMatchObject({ code: 'media_unreadable', type: 'reception.package.photo', context: { parcel: 'RB-100', reception: 'IKEA-1' }, media: [{ sha256: corrupt }], dismissible: false })
    device.close()
  })
})
