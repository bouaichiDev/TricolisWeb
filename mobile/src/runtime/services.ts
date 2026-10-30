import { authApi } from '@/auth/authApi'
import { Session } from '@/auth/session'
import type { Profile } from '@/auth/types'
import { API_URL } from '@/config'
import { EntityCache } from '@/offline/cache'
import { openAppDb } from '@/offline/expoDb'
import { httpTransport } from '@/offline/httpTransport'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { Settings } from '@/offline/settings'
import { SyncEngine } from '@/offline/syncEngine'
import { scopesFor } from '@/sync/scopes'
import { SyncRunner } from '@/sync/syncRunner'

import { deviceInfo, secureSecrets } from './device'

export interface AppServices {
  session: Session
  runner: SyncRunner
}

const PROFILE = 'session.profile'

/** Assemble l'application réelle : base SQLite, stockage sécurisé, API. */
export async function createServices(): Promise<AppServices> {
  const db = await openAppDb()
  await migrate(db)

  const settings = new Settings(db)
  const outbox = new Outbox(db)
  const cache = new EntityCache(db)

  const session = new Session({
    api: authApi(API_URL),
    secrets: secureSecrets,
    device: () => deviceInfo(),
    local: {
      pendingCount: async () => (await outbox.counts()).pending,
      profile: () => settings.get<Profile>(PROFILE),
      saveProfile: (profile) => (profile === null ? settings.remove(PROFILE) : settings.set(PROFILE, profile)),
      resetCache: () => db.transaction((tx) => cache.clear(tx)),
    },
  })

  const engine = new SyncEngine({
    db,
    transport: httpTransport({ baseUrl: API_URL, token: () => session.token() }),
    scopes: () => scopesFor(session.current),
  })

  const runner = new SyncRunner({ engine, outbox, onSessionEnd: (reason) => { void session.end(reason) } })

  return { session, runner }
}
