import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { PackageRow, PackageView } from './types'

export function usePackageSearch(depotId: string | null, query: string) {
  const { stock } = useServices()
  const read = useCallback(async (): Promise<PackageRow[]> => (depotId === null ? [] : stock.repository.search(depotId, query)), [stock, depotId, query])
  return useDeviceQuery(read, [])
}

export function usePackage(id: string) {
  const { stock } = useServices()
  const read = useCallback((): Promise<PackageView | null> => stock.repository.detail(id), [stock, id])
  return useDeviceQuery(read, null)
}
