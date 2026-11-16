/**
 * Contexte partagé par les objets 3D : l'image courante (états avant/après,
 * avancement, placements interpolés) est recalculée une fois par image par
 * `SimProvider`, puis lue par chaque objet dans sa propre boucle `useFrame`
 * — sans re-rendu React à chaque image.
 */
import { useFrame } from '@react-three/fiber'
import { useMemo, useRef, type ReactNode } from 'react'
import { computePlacements } from '@/sim/engine/positions'
import type { PlaybackStore } from '@/sim/engine/store'
import { frameAfter, frameBefore, type Timeline } from '@/sim/engine/timeline'
import { SimCtx, type FrameData } from './simContextValue'

function compute(timeline: Timeline, index: number, t: number): FrameData {
  const before = frameBefore(timeline, index)
  const after = frameAfter(timeline, index)
  const i = Math.min(index, timeline.plans.length - 1)
  const plan = timeline.plans[i]
  return { index, t, before, after, plan, placements: computePlacements(before, after, t, { plan, step: timeline.scenario.steps[i] }) }
}

export function SimProvider({ timeline, store, selectedId, select, hoveredId, hover, children }: {
  timeline: Timeline
  store: PlaybackStore
  selectedId: string | null
  select: (id: string | null) => void
  hoveredId: string | null
  hover: (id: string | null) => void
  children: ReactNode
}) {
  const frame = useRef<FrameData>(compute(timeline, store.state.index, store.state.progress))
  const last = useRef({ timeline, index: -1, t: -1 })

  useFrame(() => {
    const { index, progress } = store.state
    const l = last.current
    if (l.timeline === timeline && l.index === index && l.t === progress) return
    frame.current = compute(timeline, index, progress)
    last.current = { timeline, index, t: progress }
  }, -1)

  const value = useMemo(() => ({ frame, selectedId, select, hoveredId, hover }), [selectedId, select, hoveredId, hover])
  return <SimCtx.Provider value={value}>{children}</SimCtx.Provider>
}
