import { useCallback } from 'react'

import { dayOf } from '@/i18n/dates'
import type { Referentials } from '@/offline/transport'
import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { StopView } from '../delivery/types'
import type { TruckInventory } from '../returns/types'

import { pickActiveTour, type StopProgress, stopProgress, tourPhase } from './overview'
import type { DriverTourView } from './repository'

/** Une donnée qui ne se lit pas ne s'affiche pas : elle n'empêche pas le reste de l'écran. */
async function optional<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read()
  } catch {
    return null
  }
}

export interface DriverOverview {
  referentials: Referentials | null
  tours: DriverTourView[]
  active: DriverTourView | null
  stops: StopView[] | null
  inventory: TruckInventory | null
  /** Les tournées dont le retour reste à faire ou à suivre. */
  returns: DriverTourView[]
}

const EMPTY: DriverOverview = { referentials: null, tours: [], active: null, stops: null, inventory: null, returns: [] }

/** Ce que le tableau de bord montre, lu sur l'appareil : la tournée à continuer, ses arrêts, ses colis. */
export function useDriverOverview() {
  const { driver, delivery, returns, referentials: readReferentials } = useServices()
  const read = useCallback(async (): Promise<DriverOverview> => {
    const [tours, referentials] = await Promise.all([driver.repository.list(), readReferentials()])
    const active = pickActiveTour(tours, referentials, dayOf(new Date()))
    const [stops, inventory] = active === null ? [null, null] : await Promise.all([
      optional(() => delivery.repository.stops(active.id)),
      optional(() => returns.repository.inventory(active.id)),
    ])
    return { referentials, tours, active, stops, inventory, returns: tours.filter((tour) => ['onRoad', 'returnOnly'].includes(tourPhase(tour, referentials))) }
  }, [driver, delivery, returns, readReferentials])
  return useDeviceQuery(read, EMPTY)
}

/** L'avancement des arrêts de chaque tournée de la liste ; `null` s'il ne se lit pas. */
export function useTourStopProgress(tours: readonly DriverTourView[]) {
  const { delivery, referentials: readReferentials } = useServices()
  const ids = tours.map((tour) => tour.id).join(',')
  const read = useCallback(async (): Promise<Record<string, StopProgress | null>> => {
    const referentials = await readReferentials()
    const entries = await Promise.all(ids.split(',').filter(Boolean).map(async (id) => {
      const stops = await optional(() => delivery.repository.stops(id))
      return [id, stops === null ? null : stopProgress(stops, referentials)] as const
    }))
    return Object.fromEntries(entries)
  }, [delivery, ids, readReferentials])
  return useDeviceQuery(read, {}).data
}
