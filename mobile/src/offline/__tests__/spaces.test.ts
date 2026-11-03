import { DriverRepository } from '@/driver/tours/repository'
import { TourRepository } from '@/depot/tours/repository'
import { tourLine, toursDb } from '@/testing/toursDb'

import { EntityCache } from '../cache'
import { migrate } from '../migrations'
import { openNodeDb } from '../testing/nodeDb'

/**
 * Un compte qui a les deux espaces (propriétaire, agent qui conduit) : la même
 * tournée est servie au dépôt et au chauffeur. Chaque espace garde sa copie.
 */
describe('isolation des espaces Dépôt et Chauffeur dans le cache', () => {
  it('garde la tournée du dépôt et celle du chauffeur, chacune dans son espace', async () => {
    const { db } = await toursDb()
    const cache = new EntityCache(db)
    await db.transaction((tx) => cache.applyRows(tx, {
      tours: [{ id: 'T1', number: 'T-JOUR', date: '2026-10-31', depotId: 'D1', plannedStartAt: null, plannedEndAt: null, status: 'planned', driver: null, vehicle: null }],
      tourPackages: [tourLine('OSP1', 'T1', 'B-1', { alsoOn: [] })],
    }, 'driver'))

    const depot = await new TourRepository(db).detail('T1')
    const driver = await new DriverRepository(db).detail('T1')

    expect(depot?.lines.map((line) => line.id)).toEqual(['OSP1', 'OSP2', 'OSP3'])
    expect(driver?.lines.map((line) => line.id)).toEqual(['OSP1'])
    expect((await new TourRepository(db).list('D1')).map((tour) => tour.number)).toContain('T-JOUR')
  })

  it('migre un cache existant sans perdre ses entités', async () => {
    const db = openNodeDb()
    await db.exec(`CREATE TABLE outbox (seq INTEGER PRIMARY KEY, operation_id TEXT, target_type TEXT, target_id TEXT);
      CREATE TABLE sync_state (scope TEXT PRIMARY KEY);
      CREATE TABLE media (sha256 TEXT PRIMARY KEY);
      CREATE TABLE entities (type TEXT NOT NULL, id TEXT NOT NULL, scope TEXT NOT NULL, parent_id TEXT, data TEXT NOT NULL, PRIMARY KEY (type, id));
      INSERT INTO entities VALUES ('tour', 'T1', 'depot:D1', NULL, '{"id":"T1"}'); PRAGMA user_version = 2;`)

    await migrate(db)

    expect(await new EntityCache(db).get('tour', 'T1', 'depot:%')).toEqual({ id: 'T1' })
  })
})
