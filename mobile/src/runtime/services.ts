import { File } from 'expo-file-system'

import { authApi } from '@/auth/authApi'
import { ReceptionCommands } from '@/depot/receptions/commands'
import { ReceptionRepository } from '@/depot/receptions/repository'
import { DepotReturnCommands } from '@/depot/returns/commands'
import { DepotReturnRepository } from '@/depot/returns/repository'
import { StockCommands } from '@/depot/stock/commands'
import { StockRepository } from '@/depot/stock/repository'
import { TourCommands } from '@/depot/tours/commands'
import { ActivityCommands } from '@/driver/activities/commands'
import { ActivityRepository } from '@/driver/activities/repository'
import { DeliveryCommands } from '@/driver/delivery/commands'
import { DeliveryRepository } from '@/driver/delivery/repository'
import { ReturnCommands } from '@/driver/returns/commands'
import { ReturnRepository } from '@/driver/returns/repository'
import { DriverCommands } from '@/driver/tours/commands'
import { DriverRepository } from '@/driver/tours/repository'
import { TourRepository } from '@/depot/tours/repository'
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
import type { Referentials } from '@/offline/transport'
import { scopesFor } from '@/sync/scopes'
import { SyncRunner } from '@/sync/syncRunner'

import { deviceInfo, secureSecrets } from './device'
import { type LabelPrinter, labelPrinter } from './labels'
import { clearPhotos } from './photos'
import { openMedia } from './secureMedia'

export interface AppServices {
  session: Session
  runner: SyncRunner
  receptions: { repository: ReceptionRepository; commands: ReceptionCommands }
  stock: { repository: StockRepository; commands: StockCommands }
  tours: { repository: TourRepository; commands: TourCommands }
  driver: { repository: DriverRepository; commands: DriverCommands }
  delivery: { repository: DeliveryRepository; commands: DeliveryCommands }
  returns: { repository: ReturnRepository; commands: ReturnCommands }
  /** Service, pauses, attentes du chauffeur ; rappel de pause et résumé du jour. */
  activities: { repository: ActivityRepository; commands: ActivityCommands }
  /** Retours de tournée au dépôt : confirmation des colis, clôture. */
  depotReturns: { repository: DepotReturnRepository; commands: DepotReturnCommands }
  labels: LabelPrinter
  /** Les référentiels en cache (statuts et leurs libellés, réglages). */
  referentials: () => Promise<Referentials | null>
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
      resetForAccount: async () => {
        await db.transaction(async (tx) => {
          await cache.clear(tx)
          await tx.run('DELETE FROM outbox')
          await tx.run('DELETE FROM media')
        })
        clearPhotos()
      },
    },
  })

  const engine = new SyncEngine({
    db,
    transport: httpTransport({ baseUrl: API_URL, token: () => session.token() }),
    scopes: () => scopesFor(session.current),
    fileExists: async (path) => new File(path).exists,
    deleteFile: async (path) => { const file = new File(path); if (file.exists) file.delete() },
    openMedia,
  })

  const runner = new SyncRunner({ engine, outbox, onSessionEnd: (reason) => { void session.end(reason) } })

  return {
    session, runner,
    receptions: { repository: new ReceptionRepository(db), commands: new ReceptionCommands(db) },
    stock: { repository: new StockRepository(db), commands: new StockCommands(db) },
    tours: { repository: new TourRepository(db), commands: new TourCommands(db) },
    driver: { repository: new DriverRepository(db), commands: new DriverCommands(db) },
    delivery: { repository: new DeliveryRepository(db), commands: new DeliveryCommands(db) },
    returns: { repository: new ReturnRepository(db), commands: new ReturnCommands(db) },
    activities: { repository: new ActivityRepository(db), commands: new ActivityCommands(db) },
    depotReturns: { repository: new DepotReturnRepository(db), commands: new DepotReturnCommands(db) },
    labels: labelPrinter(API_URL, () => session.token()),
    referentials: () => cache.referential(),
  }
}
