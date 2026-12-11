import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { InventoryView } from '../inventory/repository'
import type { PickupView } from '../pickups/types'
import type { TransferDepot, TransferView } from '../transfers/types'

/** Les retraits attendus du dépôt, lus sur l'appareil. */
export function usePickups(depotId: string | null) {
  const { pickups } = useServices()
  const read = useCallback(async (): Promise<PickupView[]> => (depotId === null ? [] : pickups.list(depotId)), [pickups, depotId])
  return useDeviceQuery(read, [])
}

export function usePickup(depotId: string, id: string) {
  const { pickups } = useServices()
  const read = useCallback(() => pickups.detail(depotId, id), [pickups, depotId, id])
  return useDeviceQuery<PickupView | null>(read, null)
}

/** Les transferts du dépôt (départ et arrivée) et les dépôts de destination. */
export function useTransfers(depotId: string | null) {
  const { transfers } = useServices()
  const read = useCallback(async (): Promise<{ list: TransferView[]; depots: TransferDepot[] }> => (
    depotId === null ? { list: [], depots: [] } : { list: await transfers.list(depotId), depots: await transfers.destinations(depotId) }
  ), [transfers, depotId])
  return useDeviceQuery(read, { list: [], depots: [] })
}

export function useTransfer(depotId: string, id: string) {
  const { transfers } = useServices()
  const read = useCallback(() => transfers.detail(depotId, id), [transfers, depotId, id])
  return useDeviceQuery<TransferView | null>(read, null)
}

/** Les inventaires du dépôt, et l'avancement de cet appareil. */
export function useInventories(depotId: string | null) {
  const { inventory } = useServices()
  const read = useCallback(async (): Promise<InventoryView[]> => (depotId === null ? [] : inventory.list(depotId)), [inventory, depotId])
  return useDeviceQuery(read, [])
}

export function useInventory(depotId: string, id: string) {
  const { inventory } = useServices()
  const read = useCallback(() => inventory.detail(depotId, id), [inventory, depotId, id])
  return useDeviceQuery<InventoryView | null>(read, null)
}
