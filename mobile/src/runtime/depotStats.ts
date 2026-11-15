import type { DepotStats, StatsFetcher } from '@/depot/dashboard/stats'

/** Le tableau de bord du dépôt, lu en ligne (`GET mobile/depots/{depot}/dashboard`) ; le jeton reste dans l'en-tête. */
export function depotStatsFetcher(baseUrl: string, token: () => Promise<string | null>, timeoutMs = 10_000): StatsFetcher {
  return async (depotId, period) => {
    const bearer = await token()
    if (bearer === null) throw new Error('Session expirée : reconnectez-vous.')
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetch(`${baseUrl}/api/v1/mobile/depots/${encodeURIComponent(depotId)}/dashboard?period=${period}`, {
        headers: { Authorization: `Bearer ${bearer}`, Accept: 'application/json' }, signal: controller.signal,
      })
      if (!response.ok) throw new Error(`Tableau de bord indisponible (${response.status}).`)
      return ((await response.json()) as { data: DepotStats }).data
    } finally {
      clearTimeout(timer)
    }
  }
}
