import { useCallback } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

/** Les zones des emplacements du dépôt connus de l'appareil, triées : le choix d'un inventaire par zone. */
export function useLocationZones(depotId: string | null): string[] {
  const { locations } = useServices()
  const read = useCallback(async (): Promise<string[]> => {
    if (depotId === null) return []
    const zones = (await locations.list(depotId)).map((location) => location.zone).filter((zone): zone is string => typeof zone === 'string' && zone.trim() !== '')
    return [...new Set(zones)].sort((a, b) => a.localeCompare(b))
  }, [locations, depotId])
  return useDeviceQuery(read, []).data
}
