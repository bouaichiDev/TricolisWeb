import type { Settings } from '@/offline/settings'

export type StatsPeriod = 'today' | 'yesterday' | '7d'

/** Ce que sert `GET mobile/depots/{depot}/dashboard` (règles : docs/depot/palettes-emplacements-dashboard.md §2). */
export interface DepotStats {
  depotId: string
  period: { kind: string; from: string; to: string }
  computedAt: string
  receptions: Record<'expectedPackages' | 'packagesToCheck' | 'waiting' | 'inProgress' | 'finished' | 'withGaps' | 'late' | 'receivedPackages' | 'refusedPackages' | 'missingPackages' | 'refusedInOpenReceptions', number>
  storage: Record<'packagesInStock' | 'packagesUnplaced' | 'packagesPlaced' | 'pallets' | 'palletsUnplaced', number>
  preparation: Record<'packagesToPrepare' | 'packagesPrepared' | 'packagesMissing' | 'toursInPreparation' | 'finishedComplete' | 'finishedWithRemaining', number>
  shipping: Record<'loadingWaiting' | 'loadingInProgress' | 'loadingDone' | 'departures' | 'exitsToday', number>
  issues: Record<'anomalies' | 'claims', number> & { provisional?: number; unknown?: number; pickups?: number; transfersToShip?: number; transfersToReceive?: number; inventories?: number; inventoryGaps?: number }
  alerts: { code: string; count: number; target: string | null }[]
}

/** Le tableau lu : en direct (`live`), ou le dernier reçu, gardé sur l'appareil, avec l'heure où il a été calculé. */
export interface StatsReading {
  stats: DepotStats | null
  live: boolean
  /** Pourquoi le direct a échoué (hors ligne, serveur) ; `null` en direct. */
  error: string | null
}

export type StatsFetcher = (depotId: string, period: StatsPeriod) => Promise<DepotStats>

const key = (depotId: string, period: StatsPeriod) => `depot-stats:${depotId}:${period}`

/**
 * Le tableau de bord du dépôt : demandé au serveur, gardé pour la consultation hors ligne. Une valeur gardée n'est
 * jamais présentée comme en direct : `live` est faux et l'heure de calcul l'accompagne.
 */
export class DepotStatsStore {
  constructor(private readonly settings: Pick<Settings, 'get' | 'set'>, private readonly fetcher: StatsFetcher) {}

  async read(depotId: string, period: StatsPeriod): Promise<StatsReading> {
    try {
      const stats = await this.fetcher(depotId, period)
      if (stats.depotId !== depotId) throw new Error('Réponse d’un autre dépôt.')
      await this.settings.set(key(depotId, period), stats)
      return { stats, live: true, error: null }
    } catch (failure) {
      return { stats: await this.settings.get<DepotStats>(key(depotId, period)), live: false, error: failure instanceof Error ? failure.message : String(failure) }
    }
  }

  /** Le dernier tableau gardé, sans appel : ce que l'accueil montre d'abord. */
  cached(depotId: string, period: StatsPeriod): Promise<DepotStats | null> {
    return this.settings.get<DepotStats>(key(depotId, period))
  }
}

/** Une alerte du tableau, avec l'écran qu'elle ouvre (aucun écran : elle reste lisible, sans lien). */
export const ALERT_ROUTES: Record<string, string | null> = {
  tours: '/depot/tours', receptions: '/depot/receptions', store: '/depot/store', pallets: '/depot/pallets', provisional: '/depot/provisional',
  pickups: '/depot/pickups', transfers: '/depot/transfers', inventories: '/depot/inventory',
}
