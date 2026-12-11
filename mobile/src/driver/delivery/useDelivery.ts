import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { StopView } from './types'

export function useStops(tourId: string) {
  const { delivery } = useServices()
  const read = useCallback((): Promise<StopView[]> => delivery.repository.stops(tourId), [delivery, tourId])
  return useDeviceQuery(read, [])
}

export function useStop(tourId: string, stopId: string) {
  const { delivery } = useServices()
  const read = useCallback((): Promise<StopView | null> => delivery.repository.stop(tourId, stopId), [delivery, tourId, stopId])
  return useDeviceQuery(read, null)
}
