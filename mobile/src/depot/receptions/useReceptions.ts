import { useCallback } from 'react'

import type { Referentials } from '@/offline/transport'
import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { ReceptionRepository } from './repository'
import { receivedPackages, unstoredCount } from './selectors'
import type { ReceptionView } from './types'

type ListItem = Awaited<ReturnType<ReceptionRepository['list']>>[number]

export function useReceptionList(depotId: string | null, search: string) {
  const { receptions } = useServices()
  const read = useCallback(async (): Promise<ListItem[]> => (depotId === null ? [] : receptions.repository.list(depotId, search)), [receptions, depotId, search])
  return useDeviceQuery(read, [])
}

export function useReception(id: string) {
  const { receptions } = useServices()
  const read = useCallback((): Promise<ReceptionView | null> => receptions.repository.detail(id), [receptions, id])
  return useDeviceQuery(read, null)
}

/** Reçus mais pas rangés (bilan de clôture, informatif) : lu sur l'appareil, dans le cache du stock. */
export function useUnstoredCount(reception: ReceptionView | null) {
  const { stock } = useServices()
  const read = useCallback(async (): Promise<number> => {
    if (reception === null) return 0
    const ids = receivedPackages(reception.packages).flatMap((pkg) => (pkg.packageId ? [pkg.packageId] : []))
    const located = await stock.repository.located(reception.depotId, ids)
    return unstoredCount(reception.packages, (id) => located.has(id))
  }, [stock, reception])
  return useDeviceQuery(read, 0).data
}

export function useReferentials(): Referentials | null {
  const { referentials } = useServices()
  const read = useCallback(() => referentials(), [referentials])
  return useDeviceQuery(read, null).data
}

/** Le libellé d'un statut servi par l'API ; à défaut, son code. */
export function statusLabel(referentials: Referentials | null, source: string, code: string): string {
  return referentials?.statuses.find((status) => status.source === source && status.code === code)?.label ?? code
}
