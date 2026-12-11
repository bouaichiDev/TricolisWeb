import { StockRepository } from '@/depot/stock/repository'
import { TourRepository } from '@/depot/tours/repository'
import { EntityCache } from '@/offline/cache'
import { migrate } from '@/offline/migrations'
import type { OutgoingOperation } from '@/offline/transport'
import { SyncEngine } from '@/offline/syncEngine'
import { FakeServer } from '@/offline/testing/fakeServer'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { driverDb } from '@/testing/driverDb'
import { tourLine } from '@/testing/toursDb'

import { reloadable, reloadCount } from '../tours/reload'

/** Le serveur comme il juge vraiment : un colis se charge s'il est prêt, se livre s'il est chargé. */
function judgingServer(prepared: Set<string>) {
  const server = new FakeServer()
  const loaded = new Set<string>()
  server.judge = (operation: OutgoingOperation) => {
    const id = String(operation.payload.servicePackageId)
    if (operation.type === 'tour.package.load') {
      if (!prepared.has(id)) return { result: 'conflict', code: 'conflict', message: 'Ce colis n’est pas prêt.', current: { preparation: 'pending' } }
      loaded.add(id)
    }
    if (operation.type === 'tour.package.deliver' && !loaded.has(id)) {
      return { result: 'conflict', code: 'conflict', message: 'Ce colis n’est pas dans le camion.', current: { preparation: 'pending' } }
    }
    return null
  }
  return server
}

describe('le dépôt était hors ligne : chargement refusé, départ, puis livraison', () => {
  it('rechargé après le départ, le colis se livre : ni blocage ni opération perdue', async () => {
    const { db, commands, delivery, outbox, view } = await driverDb()
    const prepared = new Set<string>()
    const server = judgingServer(prepared)
    const engine = new SyncEngine({ db, transport: server, scopes: () => [] })
    const line = async () => (await view()).lines.find((entry) => entry.package.barcode === 'B-1')!
    const stop = async () => (await delivery.repository.stop('T1', 'S-T1'))!

    // Hors ligne au dépôt : le chauffeur charge, part, livre. Le serveur refuse le chargement puis la livraison.
    await commands.load(await view(), await line())
    await commands.depart(await view(), true, 'Départ')
    await delivery.commands.deliver(await stop(), (await stop()).lines.find((entry) => entry.id === 'OSP1')!, 'delivered', null)
    await engine.run()
    expect(await outbox.counts()).toMatchObject({ conflict: 2, pending: 0 })
    expect((await line()).local).toMatchObject({ kind: 'conflict', message: 'Ce colis n’est pas prêt.' })
    await db.run("UPDATE entities SET data = json_set(data, '$.actualStartAt', '2026-10-31T07:42:00Z', '$.status', 'in_progress') WHERE type = 'tour' AND id = 'T1'")

    // La préparation du dépôt arrive enfin. Le chauffeur rescanne : nouvelle opération, le serveur accepte.
    prepared.add('OSP1')
    await commands.load(await view(), await line())
    await engine.run()
    expect(server.applied.filter((op) => op.type === 'tour.package.load')).toHaveLength(1)
    await db.transaction((tx) => new EntityCache(db).applyRows(tx, { tourPackages: [tourLine('OSP1', 'T1', 'B-1', { preparation: 'loaded' })] }, 'driver'))

    // La livraison repart à son tour : le conflit précédent est tranché, plus rien à traiter sur ce colis.
    const refused = (await stop()).lines.find((entry) => entry.id === 'OSP1')!
    expect(refused.local).toMatchObject({ kind: 'conflict', message: 'Ce colis n’est pas dans le camion.' })
    await delivery.commands.deliver(await stop(), refused, 'delivered', null)
    await engine.run()

    expect(server.applied.filter((op) => op.type === 'tour.package.deliver')).toHaveLength(1)
    expect(await outbox.counts()).toMatchObject({ conflict: 0, pending: 0, resolved: 2 })
  })
})

describe('règles de rechargement', () => {
  const referentials = { statuses: [], transitions: [], settings: { loading: { loaded: 'loaded' }, delivery: { outcomes: ['delivered', 'refused', 'not_delivered'] }, returns: { unloaded: 'unloaded', returned: 'returned', terminalTourStatuses: ['completed', 'cancelled'] } } }
  const tour = (patch = {}) => ({ actualStartAt: 'x', status: 'in_progress', departing: false, closing: false, lines: [{ shown: 'pending' }, { shown: 'loaded' }, { shown: 'delivered' }, { shown: 'prepared', replanned: true }], ...patch })

  it('seul ce qui peut encore monter compte', () => {
    expect(reloadCount(tour(), referentials)).toBe(1)
    expect(reloadable({ shown: 'unloaded' }, referentials)).toBe(false)
    expect(reloadable({ shown: 'returned' }, referentials)).toBe(false)
  })

  it.each([
    ['pas encore partie', { actualStartAt: null }],
    ['retour seul', { returnOnly: true }],
    ['clôture écrite', { closing: true }],
    ['terminée', { status: 'completed' }],
  ])('rien à recharger : %s', (_label, patch) => {
    expect(reloadCount(tour(patch), referentials)).toBe(0)
  })

  it('un départ en attente d’envoi compte comme parti : hors ligne, pas d’impasse', () => {
    expect(reloadCount(tour({ actualStartAt: null, departing: true }), referentials)).toBe(1)
  })

  it('sans les codes servis, rien ne se recharge', () => {
    expect(reloadCount(tour(), { statuses: [], transitions: [], settings: {} })).toBe(0)
  })
})

describe('deux dépôts servent le même colis', () => {
  it('la fiche et la tournée lisent la copie du dépôt demandé, pas la première venue', async () => {
    const db = openNodeDb()
    await migrate(db)
    const cache = new EntityCache(db)
    const row = (location: string) => ({ id: 'K1', barcode: 'B', reference: null, locationCode: location, order: { number: null, customer: { code: null, name: null } }, updatedAt: null })
    await cache.put(undefined, 'package', row('A-PERIME'), 'depot:A')
    await cache.put(undefined, 'package', row('Z-JUSTE'), 'depot:Z')
    await cache.put(undefined, 'tour', { id: 'T1', number: 'A-PERIME', depotId: 'A' }, 'depot:A')
    await cache.put(undefined, 'tour', { id: 'T1', number: 'Z-JUSTE', depotId: 'Z' }, 'depot:Z')

    expect((await new StockRepository(db).detail('K1', 'Z'))?.locationCode).toBe('Z-JUSTE')
    expect((await new TourRepository(db).detail('T1', 'Z'))?.number).toBe('Z-JUSTE')
    expect(await new StockRepository(db).detail('K1', 'B')).toBeNull()
  })
})
