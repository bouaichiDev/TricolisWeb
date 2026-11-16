import { createContext, useContext, type RefObject } from 'react'
import type { StepPlan } from '@/sim/engine/choreo/plan'
import type { ScenePlacements } from '@/sim/engine/positions'
import type { World } from '@/sim/model/types'

export interface FrameData {
  index: number
  t: number
  before: World
  after: World
  placements: ScenePlacements
  plan: StepPlan
}

export interface SimContextValue {
  frame: RefObject<FrameData>
  selectedId: string | null
  select: (id: string | null) => void
  hoveredId: string | null
  hover: (id: string | null) => void
}

export const SimCtx = createContext<SimContextValue | null>(null)

export function useSim(): SimContextValue {
  const v = useContext(SimCtx)
  if (!v) throw new Error('useSim() hors de <SimProvider>')
  return v
}
