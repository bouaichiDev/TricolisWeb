import { useCallback, useEffect, useRef, useState } from 'react'

import { useSync } from './AppProvider'

/**
 * Une lecture de l'appareil (cache + opérations), relue à l'ouverture, à
 * chaque synchronisation terminée, et par `reload` après une action locale.
 * Seule la lecture la plus récente s'affiche : une lecture plus ancienne qui
 * finit après elle est ignorée.
 */
export function useDeviceQuery<T>(read: () => Promise<T>, initial: T): { data: T; loading: boolean; reload: () => Promise<void> } {
  const { snapshot } = useSync()
  const [data, setData] = useState<T>(initial)
  const [loading, setLoading] = useState(true)
  const latest = useRef(0)

  // Après une écriture réussie : une lecture qui échoue ne remonte pas, la prochaine synchronisation relira.
  const reload = useCallback(async () => {
    const ticket = ++latest.current
    const value = await read().catch(() => undefined)
    if (value === undefined || ticket !== latest.current) return
    setData(value)
    setLoading(false)
  }, [read])

  useEffect(() => {
    const ticket = ++latest.current
    // Une lecture qui échoue (base occupée…) ne laisse pas l'écran en chargement : la suivante réessaiera.
    void read().then((value) => {
      if (ticket !== latest.current) return
      setData(value)
      setLoading(false)
    }, () => { if (ticket === latest.current) setLoading(false) })
  }, [read, snapshot.lastSyncAt, snapshot.lastReport])

  return { data, loading, reload }
}
