import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { RestitutionView } from './types'

export function useRestitutions() {
  const { restitutions } = useServices()
  const read = useCallback((): Promise<RestitutionView | null> => restitutions.repository.view(), [restitutions])
  return useDeviceQuery(read, null)
}
