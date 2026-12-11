import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { TruckInventory } from './types'

export function useTruck(tourId: string) {
  const { returns } = useServices()
  const read = useCallback((): Promise<TruckInventory | null> => returns.repository.inventory(tourId), [returns, tourId])
  return useDeviceQuery(read, null)
}
