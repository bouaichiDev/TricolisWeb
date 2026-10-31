import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { DriverTourView } from './repository'

export function useDriverTourList() {
  const { driver } = useServices()
  const read = useCallback((): Promise<DriverTourView[]> => driver.repository.list(), [driver])
  return useDeviceQuery(read, [])
}

export function useDriverTour(id: string) {
  const { driver } = useServices()
  const read = useCallback((): Promise<DriverTourView | null> => driver.repository.detail(id), [driver, id])
  return useDeviceQuery(read, null)
}
