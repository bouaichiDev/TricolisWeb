import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { PackageView } from './types'

export function usePackageSearch(depotId: string | null, query: string) {
  const { stock } = useServices()
  const read = useCallback(async (): Promise<PackageView[]> => (depotId === null ? [] : stock.repository.search(depotId, query)), [stock, depotId, query])
  return useDeviceQuery(read, [])
}

export function usePackage(id: string, depotId?: string) {
  const { stock } = useServices()
  const read = useCallback((): Promise<PackageView | null> => stock.repository.detail(id, depotId), [stock, id, depotId])
  return useDeviceQuery(read, null)
}
