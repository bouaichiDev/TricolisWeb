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
import { Diagnostics } from '@/offline/diagnostics'
import { Outbox } from '@/offline/outbox'
import { OutboxIssues } from '@/offline/outboxIssues'
import { Settings } from '@/offline/settings'
import { SyncEngine } from '@/offline/syncEngine'
import type { Referentials } from '@/offline/transport'
import { IssueQueue } from '@/sync/issueQueue'
import { scopesFor } from '@/sync/scopes'
import { SyncRunner } from '@/sync/syncRunner'

import { deviceInfo, secureSecrets } from './device'
import { type LabelPrinter, labelPrinter } from './labels'
import { clearPhotos } from './photos'
import { mediaDiskBytes, mediaKeys, openMedia, secureMedia, sweepMedia } from './secureMedia'

export interface AppServices {
  session: Session
  runner: SyncRunner
  /** Le moteur seul, pour la tâche de fond : ni écran ni minuteries. */
  engine?: SyncEngine
  /** Les opérations à traiter : conflits et refus, sans plafond. */
  issues: Pick<IssueQueue, 'list' | 'defer' | 'dismiss' | 'resend' | 'retryNow'>
  diagnostics: Pick<Diagnostics, 'read'>
  mediaKeys: { lost(): Promise<boolean>; renew(): Promise<void> }
  /** Une preuve refusée, le temps de la regarder : déchiffrée, `release` efface la copie. */
  openProof: (path: string) => Promise<{ uri: string; release: () => Promise<void> }>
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
  const issues = new OutboxIssues(db)
  const diagnostics = new Diagnostics(db, settings, undefined, mediaDiskBytes)

  // Au démarrage et sans le retenir : un balayage qui échoue n'empêche rien.
  void sweepMedia(db).catch(() => undefined)

  const session = new Session({
    api: authApi(API_URL),
    secrets: secureSecrets,
    device: () => deviceInfo(),
    local: {
      pendingCount: async () => (await outbox.counts()).pending,
      atRisk: () => issues.atRisk(),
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
      forgetPersonalData: async () => {
        await db.transaction((tx) => cache.clear(tx))
        // L'identité seule reste : à la reconnexion, elle dit si un autre compte arrive sur cette file.
        const profile = await settings.get<Profile>(PROFILE)
        if (profile !== null) {
          await settings.set(PROFILE, {
            user: { id: profile.user.id, firstName: null, lastName: null, email: '' }, organization: { id: profile.organization.id, name: null },
            device: profile.device, spaces: [], depots: [], driver: null, permissions: [],
          } satisfies Profile)
        }
      },
    },
  })

  const engine = new SyncEngine({
    db,
    transport: httpTransport({ baseUrl: API_URL, token: () => session.token(), onTraffic: (sent, received) => diagnostics.traffic(sent, received) }),
    scopes: () => scopesFor(session.current),
    // Le chemin gardé en base est relu avec le dossier courant : iOS le change à chaque mise à jour.
    fileExists: (path) => secureMedia().exists(path),
    deleteFile: (path) => secureMedia().remove(path),
    openMedia,
    diagnostics,
  })

  const runner = new SyncRunner({ engine, outbox, onSessionEnd: (reason) => { void session.end(reason) } })

  return {
    session, runner, engine,
    issues: new IssueQueue(issues, settings),
    diagnostics,
    mediaKeys,
    openProof: openMedia,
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

let shared: Promise<AppServices> | null = null

/** Les services de ce contexte JS, une seule fois (l'écran et la tâche de fond s'il partagent le contexte) ; un échec se réessaie. */
export function appServices(): Promise<AppServices> {
  shared ??= createServices().catch((error: unknown) => {
    shared = null
    throw error
  })
  return shared
}
