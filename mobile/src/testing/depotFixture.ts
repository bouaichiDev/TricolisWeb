import { AliasCommands } from '@/depot/aliases/commands'
import { LocationRepository } from '@/depot/locations/repository'
import { PalletCommands } from '@/depot/pallets/commands'
import { PalletRepository } from '@/depot/pallets/repository'
import { DepotClaimCommands } from '@/depot/claims/commands'
import { ReceptionCommands } from '@/depot/receptions/commands'
import { ReceptionRepository } from '@/depot/receptions/repository'
import { EntityCache } from '@/offline/cache'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { fakeServices, profile } from './fakeServices'

/**
 * Un agent de dépôt connecté, une réception IKEA-45879 de trois colis en
 * cache sur une vraie SQLite : de quoi faire tourner les écrans du dépôt.
 */
export async function depotFixture(permissions = ['mobile.depot.access', 'receptions.view', 'receptions.check']) {
  const db = openNodeDb()
  await migrate(db)
  await db.transaction((tx) => new EntityCache(db).applyRows(tx, {
    receptions: [{ id: 'R1', externalNumber: '45879', displayNumber: 'IKEA-45879', status: 'in_progress', customer: { code: 'ikea', name: 'IKEA' }, depotId: 'DEP1', expectedAt: null, closedAt: null, version: 1 }],
    receptionPackages: ['B-1', 'B-2', 'B-3'].map((barcode) => ({
      id: `P${barcode}`, receptionId: 'R1', packageId: `K${barcode}`, barcode, reference: null, description: null, presence: 'expected', condition: 'unknown',
      status: 'pending', comment: null, checkedAt: null, version: 1,
    })),
  }, 'depot:DEP1'))

  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ permissions }) }],
    receptions: { repository: new ReceptionRepository(db), commands: new ReceptionCommands(db), claims: new DepotClaimCommands(db) },
    pallets: { repository: new PalletRepository(db), commands: new PalletCommands(db) },
    aliases: new AliasCommands(db),
    locations: new LocationRepository(db),
    referentials: {
      statuses: [{ source: 'reception', code: 'in_progress', label: 'En cours', position: 20, requiresReason: false }], transitions: [],
      settings: { receptions: { damageCauses: [{ code: 'crushed', label: 'Écrasé', requiresComment: false }, { code: 'other', label: 'Autre', requiresComment: true }] } },
    },
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })

  return { ...fake, db, outbox: new Outbox(db) }
}
