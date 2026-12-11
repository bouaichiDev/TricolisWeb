import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { PalletView } from './types'

export function usePalletList(depotId: string | null) {
  const { pallets } = useServices()
  const read = useCallback(async (): Promise<PalletView[]> => (depotId === null ? [] : pallets.repository.list(depotId)), [pallets, depotId])
  return useDeviceQuery(read, [])
}

export function usePallet(depotId: string, id: string) {
  const { pallets } = useServices()
  const read = useCallback(async () => {
    const pallet = await pallets.repository.detail(depotId, id)
    return pallet === null ? null : { pallet, packages: await pallets.repository.packages(depotId, pallet) }
  }, [pallets, depotId, id])
  return useDeviceQuery(read, null)
}
