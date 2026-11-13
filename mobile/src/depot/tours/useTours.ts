import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { TourView } from './types'

/** Les tournées du dépôt, filtrées sur l'appareil par numéro, chauffeur ou véhicule. */
export function useTourList(depotId: string | null, search = '') {
  const { tours } = useServices()
  const read = useCallback(async (): Promise<TourView[]> => (depotId === null ? [] : tours.repository.list(depotId, search)), [tours, depotId, search])
  return useDeviceQuery(read, [])
}

export function useTour(id: string, depotId?: string) {
  const { tours } = useServices()
  const read = useCallback((): Promise<TourView | null> => tours.repository.detail(id, depotId), [tours, id, depotId])
  return useDeviceQuery(read, null)
}
