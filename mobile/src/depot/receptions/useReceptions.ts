import { useCallback, useEffect, useState } from 'react'

import type { Referentials } from '@/offline/transport'
import { useServices, useSync } from '@/runtime/AppProvider'

import type { ReceptionRepository } from './repository'
import type { ReceptionView } from './types'

type ListItem = Awaited<ReturnType<ReceptionRepository['list']>>[number]

/** Relit à chaque synchronisation terminée ; `reload` après une action locale. */
function useDeviceQuery<T>(read: () => Promise<T>, initial: T): { data: T; loading: boolean; reload: () => Promise<void> } {
  const { snapshot } = useSync()
  const [data, setData] = useState<T>(initial)
  const [loading, setLoading] = useState(true)

  // Après une action de l'agent (appelé depuis un gestionnaire d'événement).
  const reload = useCallback(async () => {
    setData(await read())
  }, [read])

  // À l'ouverture et après chaque synchronisation ; une lecture dépassée est ignorée.
  useEffect(() => {
    let current = true
    void read().then((value) => {
      if (!current) return
      setData(value)
      setLoading(false)
    })
    return () => { current = false }
  }, [read, snapshot.lastSyncAt, snapshot.lastReport])

  return { data, loading, reload }
}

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

export function useReferentials(): Referentials | null {
  const { referentials } = useServices()
  const read = useCallback(() => referentials(), [referentials])
  return useDeviceQuery(read, null).data
}

/** Le libellé d'un statut servi par l'API ; à défaut, son code. */
export function statusLabel(referentials: Referentials | null, source: string, code: string): string {
  return referentials?.statuses.find((status) => status.source === source && status.code === code)?.label ?? code
}
