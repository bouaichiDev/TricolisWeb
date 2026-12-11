import { useEffect, useState } from 'react'

import { useServices, useSync } from '@/runtime/AppProvider'

import type { StatsPeriod, StatsReading } from './stats'

const NONE: StatsReading = { stats: null, live: false, error: null }

/**
 * Le tableau de bord du dépôt choisi : le dernier tableau gardé s'affiche d'abord (marqué comme tel), puis la
 * lecture en ligne le remplace ; il est relu après chaque synchronisation, pour suivre ce qui vient d'être envoyé.
 * Une lecture ne vaut que pour son dépôt et sa période : changer l'un ne montre jamais les chiffres de l'autre.
 */
export function useDepotStats(depotId: string | null, period: StatsPeriod): StatsReading & { loading: boolean } {
  const { depotStats } = useServices()
  const { snapshot } = useSync()
  const key = depotId === null ? null : `${depotId}:${period}`
  const [cached, setCached] = useState<{ key: string; reading: StatsReading } | null>(null)
  const [fresh, setFresh] = useState<{ key: string; reading: StatsReading } | null>(null)

  useEffect(() => {
    if (depotId === null || key === null) return undefined
    let alive = true
    void depotStats.cached(depotId, period).then((stats) => { if (alive && stats !== null) setCached({ key, reading: { stats, live: false, error: null } }) })
    void depotStats.read(depotId, period).then((reading) => { if (alive) setFresh({ key, reading }) })
    return () => { alive = false }
  }, [depotStats, depotId, period, key, snapshot.lastSyncAt])

  const reading = fresh?.key === key ? fresh.reading : cached?.key === key ? cached.reading : NONE
  return { ...reading, loading: key !== null && fresh?.key !== key }
}
