import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { ReturnView } from './types'

const failure = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** Les retours servis au dépôt ; une lecture en échec est dite à l'écran (`error`), la suivante réessaiera. */
export function useDepotReturnList(depotId: string | null) {
  const { depotReturns } = useServices()
  const read = useCallback(async (): Promise<{ returns: ReturnView[]; error: string | null }> => {
    if (depotId === null) return { returns: [], error: null }
    return depotReturns.repository.list(depotId).then((returns) => ({ returns, error: null }), (error: unknown) => ({ returns: [], error: failure(error) }))
  }, [depotReturns, depotId])
  const query = useDeviceQuery(read, { returns: [], error: null })
  return { ...query, returns: query.data.returns, error: query.data.error }
}

export function useDepotReturn(tourId: string) {
  const { depotReturns } = useServices()
  const read = useCallback(async (): Promise<{ view: ReturnView | null; error: string | null }> =>
    depotReturns.repository.detail(tourId).then((view) => ({ view, error: null }), (error: unknown) => ({ view: null, error: failure(error) })), [depotReturns, tourId])
  const query = useDeviceQuery(read, { view: null, error: null })
  return { ...query, view: query.data.view, error: query.data.error }
}
