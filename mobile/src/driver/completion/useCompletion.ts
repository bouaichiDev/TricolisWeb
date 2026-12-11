import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { CompletionView } from './types'

export function useCompletion(tourId: string) {
  const { driver } = useServices()
  const read = useCallback((): Promise<CompletionView | null> => driver.repository.completion(tourId), [driver, tourId])
  return useDeviceQuery(read, null)
}
