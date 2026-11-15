import { authApi } from '@/auth/authApi'
import { DepotClaimCommands } from '@/depot/claims/commands'
import { DepotStatsStore } from '@/depot/dashboard/stats'
import { PalletCommands } from '@/depot/pallets/commands'
import { PalletRepository } from '@/depot/pallets/repository'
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
import { RestitutionCommands } from '@/driver/restitution/commands'
import { RestitutionRepository } from '@/driver/restitution/repository'
import { ReturnCommands } from '@/driver/returns/commands'
import { ReturnRepository } from '@/driver/returns/repository'
import { DriverCommands } from '@/driver/tours/commands'
import { DriverRepository } from '@/driver/tours/repository'
import { TourRepository } from '@/depot/tours/repository'
import { Session } from '@/auth/session'
import type { Profile } from '@/auth/types'
import { API_URL } from '@/config'
import { setDisplayTimeZone } from '@/i18n/dates'
import { EntityCache } from '@/offline/cache'
import { openAppDb } from '@/offline/expoDb'
import { httpTransport } from '@/offline/httpTransport'
import { migrate } from '@/offline/migrations'
import { Diagnostics } from '@/offline/diagnostics'
import { Outbox } from '@/offline/outbox'
import { OutboxIssues } from '@/offline/outboxIssues'
import { Settings } from '@/offline/settings'
import { SyncEngine } from '@/offline/syncEngine'
import { type ClockSkew, clockSkew } from '@/offline/clockSkew'
import { DraftStore, type Drafts } from '@/driver/resume/drafts'
import { ResumeRepository } from '@/driver/resume/repository'
import type { Referentials } from '@/offline/transport'
import { IssueQueue } from '@/sync/issueQueue'
import { scopesFor } from '@/sync/scopes'
import { SyncRunner } from '@/sync/syncRunner'

import { deviceInfo, secureSecrets } from './device'
import { organizationTimeZone } from './displayZone'
import { depotStatsFetcher } from './depotStats'
import { type LabelPrinter, labelPrinter } from './labels'
import { clearPhotos } from './photos'
import { mediaDiskBytes, mediaFilePart, mediaKeys, openMedia, secureMedia, sweepMedia } from './secureMedia'

const CLOCK_SKEW = 'clock_skew_ms'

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
  receptions: { repository: ReceptionRepository; commands: ReceptionCommands; claims: DepotClaimCommands }
  pallets: { repository: PalletRepository; commands: PalletCommands }
  stock: { repository: StockRepository; commands: StockCommands }
  tours: { repository: TourRepository; commands: TourCommands }
  driver: { repository: DriverRepository; commands: DriverCommands }
  delivery: { repository: DeliveryRepository; commands: DeliveryCommands }
  returns: { repository: ReturnRepository; commands: ReturnCommands }
  /** Colis restés dans le camion d'une tournée qui a échappé au chauffeur. */
  restitutions: { repository: RestitutionRepository; commands: RestitutionCommands }
  /** Service, pauses, attentes du chauffeur ; rappel de pause et résumé du jour. */
  activities: { repository: ActivityRepository; commands: ActivityCommands }
  /** Retours de tournée au dépôt : confirmation des colis, clôture. */
  depotReturns: { repository: DepotReturnRepository; commands: DepotReturnCommands }
  labels: LabelPrinter
  /** Tableau de bord du dépôt : en ligne, dernier tableau gardé hors ligne. */
  depotStats: DepotStatsStore
  /** Les formulaires en cours et ce qu'il y a à reprendre après une fermeture. */
  drafts: Drafts
  resume: Pick<ResumeRepository, 'plan'>
  clock: ClockSkew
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
          await tx.run('DELETE FROM activity_drafts')
        })
        clearPhotos()
      },
      forgetPersonalData: async () => {
        await db.transaction(async (tx) => {
          await cache.clear(tx)
          await tx.run('DELETE FROM activity_drafts')
        })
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
  // Le fuseau d'affichage suit les référentiels et la session : au démarrage, à chaque changement de session, à chaque passage terminé.
  const applyTimeZone = async () => setDisplayTimeZone(organizationTimeZone(await cache.referential(), session.current))
  session.subscribe(() => { void applyTimeZone().catch(() => undefined) })

  const drafts = new DraftStore(db)
  // L'écart d'horloge survit à un redémarrage sans réseau ; il n'est réécrit que s'il change vraiment.
  let skew: number | null = null
  void settings.get<number>(CLOCK_SKEW).then((known) => { skew ??= known }, () => undefined)
  const clock = clockSkew({
    get: () => skew,
    set: (value) => {
      const moved = skew === null || Math.abs(value - skew) > 5_000
      skew = value
      if (moved) void settings.set(CLOCK_SKEW, value).catch(() => undefined)
    },
  })

  const engine = new SyncEngine({
    db,
    transport: httpTransport({ baseUrl: API_URL, token: () => session.token(), filePart: mediaFilePart, onServerDate: (date) => clock.note(date), onTraffic: (sent, received) => diagnostics.traffic(sent, received) }),
    scopes: () => scopesFor(session.current),
    // Le chemin gardé en base est relu avec le dossier courant : iOS le change à chaque mise à jour.
    fileExists: (path) => secureMedia().exists(path),
    deleteFile: (path) => secureMedia().remove(path),
    openMedia,
    diagnostics,
  })

  const runner = new SyncRunner({ engine, outbox, stuck: () => issues.stuck(), onSessionEnd: (reason) => { void session.end(reason) } })

  let lastReport = runner.snapshot.lastReport
  runner.subscribe((snapshot) => {
    if (snapshot.lastReport === lastReport) return
    lastReport = snapshot.lastReport
    void applyTimeZone().catch(() => undefined)
  })

  return {
    session, runner, engine,
    issues: new IssueQueue(issues, settings),
    diagnostics,
    mediaKeys,
    openProof: openMedia,
    receptions: { repository: new ReceptionRepository(db), commands: new ReceptionCommands(db), claims: new DepotClaimCommands(db) },
    pallets: { repository: new PalletRepository(db), commands: new PalletCommands(db) },
    stock: { repository: new StockRepository(db), commands: new StockCommands(db) },
    tours: { repository: new TourRepository(db), commands: new TourCommands(db) },
    driver: { repository: new DriverRepository(db), commands: new DriverCommands(db) },
    delivery: { repository: new DeliveryRepository(db), commands: new DeliveryCommands(db) },
    returns: { repository: new ReturnRepository(db), commands: new ReturnCommands(db) },
    restitutions: { repository: new RestitutionRepository(db), commands: new RestitutionCommands(db) },
    activities: { repository: new ActivityRepository(db), commands: new ActivityCommands(db) },
    depotReturns: { repository: new DepotReturnRepository(db), commands: new DepotReturnCommands(db) },
    labels: labelPrinter(API_URL, () => session.token()),
    depotStats: new DepotStatsStore(settings, depotStatsFetcher(API_URL, () => session.token())),
    drafts,
    resume: new ResumeRepository(db, drafts),
    clock,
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
