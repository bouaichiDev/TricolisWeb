import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { TourView } from './types'

export function useTourList(depotId: string | null) {
  const { tours } = useServices()
  const read = useCallback(async (): Promise<TourView[]> => (depotId === null ? [] : tours.repository.list(depotId)), [tours, depotId])
  return useDeviceQuery(read, [])
}

export function useTour(id: string, depotId?: string) {
  const { tours } = useServices()
  const read = useCallback((): Promise<TourView | null> => tours.repository.detail(id, depotId), [tours, id, depotId])
  return useDeviceQuery(read, null)
}
