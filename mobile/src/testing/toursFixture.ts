import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'

import { fakeServices, profile } from './fakeServices'
import { toursDb } from './toursDb'

/** Un agent du dépôt D1 connecté, les tournées de `toursDb` sur une vraie SQLite. */
export async function toursFixture(permissions = ['mobile.depot.access', 'tours.prepare']) {
  const tours = await toursDb(openNodeDb())

  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ permissions, depots: [{ id: 'D1', name: 'Paris Nord', code: 'PAR' }] }) }],
    tours: { repository: tours.repository, commands: tours.commands },
    referentials: await new EntityCache(tours.db).referential(),
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })

  return { ...fake, ...tours }
}
