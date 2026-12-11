import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { PackageView } from './types'

export function usePackageSearch(depotId: string | null, query: string) {
  const { stock } = useServices()
  const read = useCallback(async (): Promise<PackageView[]> => (depotId === null ? [] : stock.repository.search(depotId, query)), [stock, depotId, query])
  return useDeviceQuery(read, [])
}

/** Les colis rangés pendant cette session, relus : chacun dit où en est son rangement. */
export function useStoredPackages(depotId: string, ids: readonly string[]) {
  const { stock } = useServices()
  const read = useCallback(async () => {
    const found = await Promise.all(ids.map((id) => stock.repository.detail(id, depotId)))
    return new Map(ids.map((id, index): [string, PackageView | null] => [id, found[index]]))
  }, [stock, depotId, ids])
  return useDeviceQuery(read, new Map<string, PackageView | null>())
}

export function usePackage(id: string, depotId?: string) {
  const { stock } = useServices()
  const read = useCallback((): Promise<PackageView | null> => stock.repository.detail(id, depotId), [stock, id, depotId])
  return useDeviceQuery(read, null)
}
