/**
 * Qui scanne quoi, à l'instant `t` : les colis scannés pendant l'étape sont
 * lus l'un après l'autre par le membre du personnel terrain le plus proche.
 */
import type { Vec3 } from '@/sim/layout/places'
import type { FrameData } from '../../simContextValue'
import { actorPlacement } from '../actorPlacement'

const SCANNERS = ['clk-lucas', 'clk-nadia', 'drv-karim', 'drv-sophie']

export interface ScanTarget { actor: string; target: Vec3; strength: number }

function targetPosition(f: FrameData, id: string): Vec3 | null {
  const pkg = f.placements.packages[id]
  if (pkg && pkg.opacity > 0.2) return [pkg.pos[0], pkg.pos[1] + 0.25, pkg.pos[2]]
  const pal = f.placements.pallets[id]
  return pal ? [pal.pos[0], pal.pos[1] + 0.3, pal.pos[2]] : null
}

export function scanTarget(f: FrameData): ScanTarget | null {
  const ids = f.after.scans
  if (!ids.length || f.t <= 0.02 || f.t >= 0.98) return null
  const slot = Math.min(Math.floor(f.t * ids.length), ids.length - 1)
  const local = f.t * ids.length - slot
  const target = targetPosition(f, ids[slot])
  if (!target) return null
  let best: { actor: string; d: number } | null = null
  for (const actor of SCANNERS) {
    const a = actorPlacement(f, actor)
    if (!a?.visible) continue
    const d = Math.hypot(a.x - target[0], a.z - target[2])
    if (d < 9 && (!best || d < best.d)) best = { actor, d }
  }
  if (!best) return null
  return { actor: best.actor, target, strength: Math.sin(Math.PI * Math.min(Math.max(local, 0), 1)) }
}
