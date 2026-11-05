import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { DepotAccess } from '../access'
import { type DepotSummary, summarize } from './summary'

const EMPTY: DepotSummary = { receptions: null, tours: null, returns: null, anomalies: [] }

/** Une liste, ou `null` : pas le droit, ou une lecture en panne qui ne doit pas éteindre le reste du tableau de bord. */
async function attempt<T>(allowed: boolean, read: () => Promise<T>): Promise<T | null> {
  if (!allowed) return null
  try {
    return await read()
  } catch {
    return null
  }
}

/** Les compteurs d'un dépôt, relus à chaque synchronisation terminée ; ce que l'agent ne peut pas ouvrir n'est pas lu. */
export function useDepotSummary(depotId: string | null, access: DepotAccess) {
  const { receptions, tours, depotReturns } = useServices()
  const read = useCallback(async (): Promise<DepotSummary> => {
    if (depotId === null) return EMPTY
    const [receptionList, tourList, returnList] = await Promise.all([
      attempt(access.receptions, () => receptions.repository.list(depotId)),
      attempt(access.prepare, () => tours.repository.list(depotId)),
      attempt(access.returns, () => depotReturns.repository.list(depotId)),
    ])
    return summarize({ receptions: receptionList, tours: tourList, returns: returnList })
  }, [receptions, tours, depotReturns, depotId, access.receptions, access.prepare, access.returns])

  return useDeviceQuery(read, EMPTY)
}
