import { EntityCache } from '@/offline/cache'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { DepotClaimCommands } from '@/depot/claims/commands'
import { ReceptionCommands } from '@/depot/receptions/commands'
import { ReceptionRepository } from '@/depot/receptions/repository'

/** Deux réceptions du dépôt D1 en cache ; R1 porte trois colis attendus. */
export async function receptionDb() {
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
        id: `P${barcode}`, receptionId: 'R1', packageId: `K${barcode}`, barcode, reference: null, description: null, presence: 'expected', condition: 'unknown',
        status: 'pending', comment: null, checkedAt: null, version: 1,
      })),
    }, 'depot:D1')
  })
  const repository = new ReceptionRepository(db)
  const view = async () => (await repository.detail('R1'))!
  return { db, repository, commands: new ReceptionCommands(db), claims: new DepotClaimCommands(db), outbox: new Outbox(db), view }
}
