import type { SyncSnapshot } from '@/sync/syncSnapshot'

export type NetworkKind = 'wifi' | '5g' | '4g' | '3g' | '2g' | 'ethernet' | 'mobile' | 'offline' | 'unknown'
export type ServerState = 'reachable' | 'unreachable' | 'failing' | 'checking' | 'unknown' | 'noNetwork'
export type SyncState = 'synced' | 'syncing' | 'pending' | 'error' | 'conflict' | 'never'

/** Ce que l'indicateur lit de NetInfo : `details` varie selon le type de réseau. */
export interface NetworkReading {
  type: string
  isConnected: boolean | null
  details: unknown
}

export interface ConnectivityView {
  network: NetworkKind
  server: ServerState
  sync: SyncState
  pending: number
  /** Conflits, refus et fichiers bloqués. */
  toHandle: number
  lastSyncAt: string | null
  /** La dernière fois qu'un passage a tenté de joindre le serveur, réussi ou non. */
  lastAttemptAt: string | null
}

const GENERATIONS: Partial<Record<string, NetworkKind>> = { '2g': '2g', '3g': '3g', '4g': '4g', '5g': '5g' }

/**
 * Le type de réseau, tel que le système le dit. Une génération que le système ne donne pas reste « mobile » : jamais de 4G ni
 * de 5G par supposition. Android annonce souvent la 5G non autonome comme de la 4G : on affiche ce qu'il dit.
 */
export function networkKind({ type, isConnected, details }: NetworkReading): NetworkKind {
  if (isConnected === false || type === 'none') return 'offline'
  if (isConnected === null) return 'unknown'
  if (type === 'wifi') return 'wifi'
  if (type === 'ethernet') return 'ethernet'
  if (type !== 'cellular') return 'unknown'
  const generation = (details as { cellularGeneration?: string | null } | null)?.cellularGeneration

  return (generation ? GENERATIONS[generation] : undefined) ?? 'mobile'
}

/**
 * L'accès à l'API Laravel. Seule la réponse à un vrai passage de synchronisation en décide : un réseau présent ne prouve rien (portail
 * captif, serveur en panne). Seule une panne 5xx dit « en erreur » : un 401 ou un refus de périmètre, c'est un serveur qui a répondu.
 */
export function serverState(network: NetworkKind, snapshot: Pick<SyncSnapshot, 'running' | 'lastReport'>): ServerState {
  if (network === 'offline') return 'noNetwork'
  // Un nouvel essai ne le rend pas joignable : il le reste jusqu'à une réponse, sans clignoter d'un essai à l'autre.
  if (snapshot.lastReport?.error === 'network') return 'unreachable'
  if (snapshot.running) return 'checking'
  if (snapshot.lastReport === null) return 'unknown'
  return snapshot.lastReport.error === 'server' ? 'failing' : 'reachable'
}

/** Une opération restée sur l'appareil n'est jamais dite synchronisée ; un serveur injoignable non plus. */
export function syncState(snapshot: Pick<SyncSnapshot, 'running' | 'counts' | 'stuck' | 'lastReport' | 'lastSyncAt'>): SyncState {
  const error = snapshot.lastReport?.error ?? null
  if (snapshot.counts.conflict + snapshot.counts.rejected > 0) return 'conflict'
  if (snapshot.stuck > 0 || (error !== null && error !== 'network')) return 'error'
  if (snapshot.running) return 'syncing'
  if (snapshot.counts.pending > 0 || error === 'network') return 'pending'
  return snapshot.lastSyncAt === null ? 'never' : 'synced'
}

export function connectivityView(reading: NetworkReading, snapshot: SyncSnapshot): ConnectivityView {
  const network = networkKind(reading)

  return {
    network,
    server: serverState(network, snapshot),
    sync: syncState(snapshot),
    pending: snapshot.counts.pending,
    toHandle: snapshot.counts.conflict + snapshot.counts.rejected + snapshot.stuck,
    lastSyncAt: snapshot.lastSyncAt,
    lastAttemptAt: snapshot.lastAttemptAt,
  }
}

/** Le panneau s'ouvre sur une réponse fraîche : au-delà d'une minute sans essai, on en redemande une, une seule fois. */
export const STALE_AFTER_MS = 60_000

export function isStale(view: Pick<ConnectivityView, 'lastAttemptAt' | 'network'>, now: number): boolean {
  if (view.network === 'offline') return false
  return view.lastAttemptAt === null || now - new Date(view.lastAttemptAt).getTime() > STALE_AFTER_MS
}
