/**
 * État de l'application : scénario choisi, lecture, sélection, caméra.
 * Le scénario initial peut être passé dans l'URL : `#/transfer`.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { PlaybackStore, usePlayback } from '@/sim/engine/store'
import { frameAfter, frameBefore, timelineOf } from '@/sim/engine/timeline'
import { SCENARIOS, scenarioById } from '@/sim/scenarios'
import { useViewSettings } from './viewSettings'

const fromHash = () => {
  const id = typeof location === 'undefined' ? '' : location.hash.replace(/^#\/?/, '')
  return SCENARIOS.some((s) => s.id === id) ? id : SCENARIOS[0].id
}

export function useSimulation() {
  const [scenarioId, setScenarioId] = useState(fromHash)
  const scenario = scenarioById(scenarioId)
  const timeline = useMemo(() => timelineOf(scenario), [scenario])
  const [store] = useState(() => {
    const s = new PlaybackStore()
    s.load(timelineOf(scenarioById(fromHash())).durations)
    return s
  })
  const [selectedId, setSelectedId] = useState<string | null>(scenario.focus)
  const view = useViewSettings()
  const [resetKey, setResetKey] = useState(0)

  const index = usePlayback(store, (s) => Math.min(s.index, timeline.frames.length - 1))
  const finished = usePlayback(store, (s) => s.finished)

  const chooseScenario = useCallback((id: string) => {
    const next = scenarioById(id)
    store.load(timelineOf(next).durations)
    setScenarioId(next.id)
    setSelectedId(next.focus)
    history.replaceState(null, '', `#/${next.id}`)
  }, [store])

  useEffect(() => () => store.dispose(), [store])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select, button')) return
      if (view.cameraMode === 'explore' && e.key.startsWith('Arrow')) return
      if (e.code === 'Space') { e.preventDefault(); store.dispatch({ type: 'toggle' }) }
      else if (e.key === 'ArrowRight') store.dispatch({ type: 'next' })
      else if (e.key === 'ArrowLeft') store.dispatch({ type: 'prev' })
      else if (e.key === 'Home') store.dispatch({ type: 'restart' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [store, view.cameraMode])

  const before = frameBefore(timeline, index)
  const after = frameAfter(timeline, index)
  const movingVehicle = Object.keys(after.vehicles).find((id) => before.vehicles[id]?.node !== after.vehicles[id].node) ?? null

  return {
    scenario, timeline, store, index, finished, before, after, movingVehicle,
    step: scenario.steps[index],
    selectedId, select: setSelectedId,
    ...view,
    resetKey, resetView: () => setResetKey((k) => k + 1),
    chooseScenario,
  }
}

export type Simulation = ReturnType<typeof useSimulation>
