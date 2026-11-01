import { useCallback, useEffect, useState } from 'react'

import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'

import type { ActivityState } from './types'

export function useActivities() {
  const { activities } = useServices()
  const read = useCallback((): Promise<ActivityState | null> => activities.repository.state(), [activities])
  return useDeviceQuery(read, null)
}

/** Redessine l'écran chaque minute (temps écoulé de l'activité ouverte, rappel de pause) ; l'heure se lit à chaque rendu. */
export function useMinuteTick(everyMs = 60_000): void {
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), everyMs)
    return () => clearInterval(timer)
  }, [everyMs])
}
