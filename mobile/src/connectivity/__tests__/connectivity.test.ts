import type { SyncReport } from '@/offline/syncEngine'
import type { SyncSnapshot } from '@/sync/syncSnapshot'

import { connectivityView, isStale, networkKind, type NetworkReading, serverState, syncState } from '../connectivity'

const report = (error: SyncReport['error']): SyncReport => ({ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error })
const snapshot = (patch: Partial<SyncSnapshot> = {}): SyncSnapshot => ({
  running: false,
  counts: { pending: 0, accepted: 0, rejected: 0, conflict: 0, resolved: 0 },
  stuck: 0,
  journal: [],
  lastReport: report(null),
  lastSyncAt: '2026-11-04T10:00:00.000Z',
  lastAttemptAt: '2026-11-04T10:00:00.000Z',
  retryInMs: null,
  ...patch,
})
const reading = (type: string, isConnected: boolean | null = true, details: unknown = null): NetworkReading => ({ type, isConnected, details })
const cellular = (cellularGeneration: string | null) => reading('cellular', true, { cellularGeneration })

describe('le type de réseau', () => {
  it.each([
    ['Wi-Fi', reading('wifi'), 'wifi'],
    ['Ethernet', reading('ethernet'), 'ethernet'],
    ['2G', cellular('2g'), '2g'],
    ['3G', cellular('3g'), '3g'],
    ['4G', cellular('4g'), '4g'],
    ['5G', cellular('5g'), '5g'],
    ['pas de réseau', reading('none', false), 'offline'],
    ['type présent mais déconnecté', reading('wifi', false), 'offline'],
    ['encore inconnu', reading('unknown', null), 'unknown'],
    ['connecté par un type sans intérêt', reading('vpn'), 'unknown'],
  ])('%s', (_name, value, expected) => {
    expect(networkKind(value)).toBe(expected)
  })

  it.each([
    ['génération absente', cellular(null)],
    ['génération inconnue du code', cellular('6g')],
    ['pas de détails', reading('cellular', true, null)],
  ])('mobile sans génération annoncée : jamais de 4G ni de 5G par supposition (%s)', (_name, value) => {
    expect(networkKind(value)).toBe('mobile')
  })
})

describe('l’accès au serveur ne se déduit pas du réseau', () => {
  it('Wi-Fi ou 5G, mais le dernier passage n’a pas abouti : injoignable', () => {
    for (const network of ['wifi', '5g'] as const) {
      expect(serverState(network, snapshot({ lastReport: report('network') }))).toBe('unreachable')
    }
  })

  it('un réseau sans passage encore fait ne dit rien du serveur', () => {
    expect(serverState('wifi', snapshot({ lastReport: null }))).toBe('unknown')
  })

  it('pendant un passage, une réussite précédente ne vaut plus ; un échec reste un échec jusqu’à une réponse', () => {
    expect(serverState('wifi', snapshot({ running: true }))).toBe('checking')
    expect(serverState('wifi', snapshot({ running: true, lastReport: report('network') }))).toBe('unreachable')
  })

  it('une panne 5xx se distingue d’un serveur injoignable ; un refus reste une réponse', () => {
    expect(serverState('wifi', snapshot({ lastReport: report('server') }))).toBe('failing')
    expect(serverState('wifi', snapshot({ lastReport: report('scope') }))).toBe('reachable')
  })

  it('hors ligne : pas de réseau, même si le dernier passage avait réussi', () => {
    expect(serverState('offline', snapshot())).toBe('noNetwork')
  })
})

describe('l’état de synchronisation', () => {
  const counts = (patch: Partial<SyncSnapshot['counts']>) => ({ pending: 0, accepted: 0, rejected: 0, conflict: 0, resolved: 0, ...patch })

  it.each<[string, Partial<SyncSnapshot>, string]>([
    ['tout passé', {}, 'synced'],
    ['en cours', { running: true }, 'syncing'],
    ['une opération sur l’appareil', { counts: counts({ pending: 2 }) }, 'pending'],
    ['serveur injoignable, rien à envoyer : pas « synchronisé »', { lastReport: report('network') }, 'pending'],
    ['panne du serveur', { lastReport: report('server') }, 'error'],
    ['un fichier bloqué', { stuck: 1 }, 'error'],
    ['un conflit', { counts: counts({ conflict: 1 }) }, 'conflict'],
    ['un refus', { counts: counts({ rejected: 1 }) }, 'conflict'],
    ['un conflit passe avant tout', { running: true, counts: counts({ conflict: 1, pending: 3 }) }, 'conflict'],
    ['jamais fait', { lastReport: null, lastSyncAt: null }, 'never'],
  ])('%s', (_name, patch, expected) => {
    expect(syncState(snapshot(patch))).toBe(expected)
  })
})

describe('la vue complète', () => {
  it('garde les trois informations séparées', () => {
    expect(connectivityView(reading('wifi'), snapshot({ lastReport: report('network'), counts: { pending: 3, accepted: 0, rejected: 0, conflict: 0, resolved: 0 } }))).toMatchObject({
      network: 'wifi',
      server: 'unreachable',
      sync: 'pending',
      pending: 3,
    })
  })

  it('un essai vieux de plus d’une minute se redemande ; hors ligne, jamais', () => {
    const now = new Date('2026-11-04T10:02:00.000Z').getTime()

    expect(isStale({ network: 'wifi', lastAttemptAt: '2026-11-04T10:00:00.000Z' }, now)).toBe(true)
    expect(isStale({ network: 'wifi', lastAttemptAt: '2026-11-04T10:01:30.000Z' }, now)).toBe(false)
    expect(isStale({ network: 'wifi', lastAttemptAt: null }, now)).toBe(true)
    expect(isStale({ network: 'offline', lastAttemptAt: null }, now)).toBe(false)
  })
})
