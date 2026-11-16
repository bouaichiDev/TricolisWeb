import type { FrameData } from './simContextValue'

const BUSY = ['pick', 'carry', 'put', 'push', 'scan', 'sign', 'present']

/** Personne qui agit le plus visiblement à cet instant (porteur, opérateur, scanneur). */
export function mainActor(f: FrameData): string | null {
  const busy = Object.entries(f.placements.actors).find(([, a]) => a.visible && BUSY.includes(a.posture))
  return busy?.[0] ?? f.plan.tasks[0]?.actor ?? null
}
