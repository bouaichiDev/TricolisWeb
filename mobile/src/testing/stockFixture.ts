import { openNodeDb } from '@/offline/testing/nodeDb'
import type { PackagePhoto } from '@/runtime/labels'

import { fakeServices, profile } from './fakeServices'
import { stockDb } from './stockDb'

/**
 * Un agent du dépôt D1 connecté, le stock de `stockDb` sur une vraie SQLite,
 * et une imprimante factice qui note les impressions et sert `gallery` (ou échoue sur demande).
 */
export async function stockFixture(permissions = ['mobile.depot.access', 'packages.store']) {
  const stock = await stockDb(openNodeDb())
  const printed: [string, string][] = []
  const printer = { fail: false }
  const gallery: PackagePhoto[] = []

  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ permissions, depots: [{ id: 'D1', name: 'Paris Nord', code: 'PAR' }] }) }],
    stock: { repository: stock.repository, commands: stock.commands },
    labels: {
      print: async (packageId, depotId) => {
        if (printer.fail) throw new Error('réseau coupé')
        printed.push([packageId, depotId])
      },
      photos: async () => {
        if (printer.fail) throw new Error('réseau coupé')
        return gallery
      },
    },
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })

  return { ...fake, ...stock, printed, printer, gallery }
}
