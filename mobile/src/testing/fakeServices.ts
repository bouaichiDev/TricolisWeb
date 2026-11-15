import { DepotStatsStore } from '@/depot/dashboard/stats'
import type { AuthApi } from '@/auth/authApi'
import { Session } from '@/auth/session'
import { memoryDrafts } from '@/driver/resume/drafts'
import { clockSkew } from '@/offline/clockSkew'
import type { LoginOutcome, Profile } from '@/auth/types'
import type { JournalEntry, OutboxStatus } from '@/offline/outbox'
import type { SyncReport } from '@/offline/syncEngine'
import type { Referentials } from '@/offline/transport'
import type { AppServices } from '@/runtime/services'
import { SyncRunner } from '@/sync/syncRunner'

export const profile = (patch: Partial<Profile> = {}): Profile => ({
  user: { id: 'U1', firstName: 'Sara', lastName: 'Agent', email: 'sara@test' },
  organization: { id: 'O1', name: 'Tricolis Démo' },
  device: { id: 'D1' },
  spaces: ['depot'],
  depots: [{ id: 'DEP1', name: 'Paris Nord', code: 'PAR' }],
  driver: null,
  permissions: ['mobile.depot.access'],
  ...patch,
})

interface FakeOptions {
  outcomes?: LoginOutcome[]
  pending?: number
  atRisk?: { operations: number; media: number }
  /** Le profil déjà sur l'appareil. */
  cached?: Profile | null
  issues?: AppServices['issues']
  diagnostics?: AppServices['diagnostics']
  mediaKeys?: AppServices['mediaKeys']
  openProof?: AppServices['openProof']
  counts?: Partial<Record<OutboxStatus, number>>
  stuck?: number
  journal?: JournalEntry[]
  reports?: SyncReport[]
  /** Module des réceptions (sur une vraie base Node) et référentiels, pour les écrans du dépôt. */
  receptions?: AppServices['receptions']
  pallets?: AppServices['pallets']
  depotStats?: AppServices['depotStats']
  aliases?: AppServices['aliases']
  locations?: AppServices['locations']
  provisional?: AppServices['provisional']
  labelContent?: AppServices['labelContent']
  printers?: AppServices['printers']
  labelHistory?: AppServices['labelHistory']
  pickups?: AppServices['pickups']
  transfers?: AppServices['transfers']
  inventory?: AppServices['inventory']
  stock?: AppServices['stock']
  tours?: AppServices['tours']
  driver?: AppServices['driver']
  delivery?: AppServices['delivery']
  returns?: AppServices['returns']
  restitutions?: AppServices['restitutions']
  activities?: AppServices['activities']
  depotReturns?: AppServices['depotReturns']
  labels?: AppServices['labels']
  referentials?: Referentials | null
  drafts?: AppServices['drafts']
  resume?: AppServices['resume']
  clock?: AppServices['clock']
}

/** Services de test : vraie session et vrai déclencheur, dépendances en mémoire. */
export function fakeServices(options: FakeOptions = {}) {
  const outcomes = [...(options.outcomes ?? [])]
  const reports = [...(options.reports ?? [])]
  const logins: unknown[] = []
  let cached: Profile | null = options.cached ?? null
  const secrets = new Map<string, string>()
  const resets: number[] = []

  const api: AuthApi = {
    login: async (credentials) => { logins.push(credentials); return outcomes.shift() ?? { kind: 'offline' } },
    me: async () => 'offline',
    logout: async () => undefined,
  }

  const session = new Session({
    api,
    secrets: { get: async (k) => secrets.get(k) ?? null, set: async (k, v) => { secrets.set(k, v) }, remove: async (k) => { secrets.delete(k) } },
    local: {
      pendingCount: async () => options.pending ?? 0,
      atRisk: async () => options.atRisk ?? { operations: 0, media: 0 },
      profile: async () => cached,
      saveProfile: async (p) => { cached = p },
      resetForAccount: async () => { resets.push(1) },
      forgetPersonalData: async () => undefined,
    },
    device: async () => ({ deviceUid: 'device-uid-1', deviceName: 'Test', platform: 'android', appVersion: '1.0.0' }),
  })

  const syncCalls: number[] = []
  const resolved: string[] = []
  const runner = new SyncRunner({
    engine: {
      run: async () => {
        syncCalls.push(Date.now())
        return reports.shift() ?? { pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: null }
      },
    },
    outbox: {
      counts: async () => ({ pending: 0, accepted: 0, rejected: 0, conflict: 0, resolved: 0, ...options.counts }),
      journal: async () => options.journal ?? [],
      resolve: async (_tx: undefined, operationId: string) => { resolved.push(operationId) },
    },
    stuck: async () => options.stuck ?? 0,
    onSessionEnd: (reason) => { void session.end(reason) },
    schedule: () => () => undefined,
  })

  const unset = (): never => { throw new Error('Module non configuré dans ce test.') }
  const services: AppServices = {
    session, runner,
    receptions: options.receptions ?? { get repository() { return unset() }, get commands() { return unset() }, get claims() { return unset() } },
    pallets: options.pallets ?? { get repository() { return unset() }, get commands() { return unset() } },
    provisional: options.provisional ?? ({ recent: async () => [] } as unknown as AppServices['provisional']),
    labelContent: options.labelContent ?? (async () => null),
    printers: options.printers ?? [],
    labelHistory: options.labelHistory ?? ({ record: async () => 'x' } as unknown as AppServices['labelHistory']),
    pickups: options.pickups ?? ({ list: async () => [], detail: async () => null, find: async () => null } as unknown as AppServices['pickups']),
    transfers: options.transfers ?? ({ list: async () => [], detail: async () => null, destinations: async () => [] } as unknown as AppServices['transfers']),
    inventory: options.inventory ?? ({ list: async () => [], detail: async () => null } as unknown as AppServices['inventory']),
    locations: options.locations ?? ({ list: async () => [], find: async () => null } as unknown as AppServices['locations']),
    aliases: options.aliases ?? ({ associate: async () => unset(), deactivate: async () => unset() } as unknown as AppServices['aliases']),
    stock: options.stock ?? { get repository() { return unset() }, get commands() { return unset() } },
    tours: options.tours ?? { get repository() { return unset() }, get commands() { return unset() } },
    driver: options.driver ?? { get repository() { return unset() }, get commands() { return unset() } },
    delivery: options.delivery ?? { get repository() { return unset() }, get commands() { return unset() } },
    returns: options.returns ?? { get repository() { return unset() }, get commands() { return unset() } },
    restitutions: options.restitutions ?? { get repository() { return unset() }, get commands() { return unset() } },
    activities: options.activities ?? { get repository() { return unset() }, get commands() { return unset() } },
    depotReturns: options.depotReturns ?? { get repository() { return unset() }, get commands() { return unset() } },
    labels: options.labels ?? { print: async () => unset(), photos: async () => unset() },
    depotStats: options.depotStats ?? new DepotStatsStore({ get: async () => null, set: async () => undefined }, async () => { throw new Error('hors ligne') }),
    drafts: options.drafts ?? memoryDrafts(),
    resume: options.resume ?? { plan: async () => ({ activities: [], stale: [], settled: [] }) },
    clock: options.clock ?? clockSkew(),
    referentials: async () => options.referentials ?? null,
    issues: options.issues ?? { get list() { return unset() }, get defer() { return unset() }, get dismiss() { return unset() }, get resend() { return unset() }, get retryNow() { return unset() } },
    diagnostics: options.diagnostics ?? { read: async () => ({ passes: 0, durationMs: 0, bytesSent: 0, bytesReceived: 0, failures: {}, windowDays: 7, lastDurationMs: null, lastSuccessAt: null, lastFailure: null, queue: 0, issues: 0, mediaFiles: 0, mediaBytes: 0, purgedOperations: 0, purgedFiles: 0 }) },
    mediaKeys: options.mediaKeys ?? { lost: async () => false, renew: async () => undefined },
    openProof: options.openProof ?? (async () => unset()),
  }
  return { services, session, runner, logins, syncCalls, resolved, resets }
}
