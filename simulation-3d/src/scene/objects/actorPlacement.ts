/**
 * Position d'un personnage à l'instant `t` de l'étape (marche entre deux
 * repères, apparition/disparition quand il monte ou descend d'un véhicule).
 */
import { easeInOut } from '@/sim/engine/positions'
import { SPOTS } from '@/sim/layout/spots'
import type { Pose } from '@/sim/layout/vehiclePath'
import type { World } from '@/sim/model/types'
import type { FrameData } from '../simContextValue'

function spotPosition(w: World, id: string, vehicles: Record<string, Pose>): { pos: [number, number]; visible: boolean } | null {
  const spot = w.actors[id]?.spot
  if (!spot || spot === 'hidden') return null
  if (spot.startsWith('vehicle:')) {
    const v = vehicles[spot.slice(8)]
    return v ? { pos: [v.x, v.z], visible: false } : null
  }
  const s = SPOTS[spot]
  return s ? { pos: [s[0], s[2]], visible: spot !== 'customer-inside' } : null
}

export interface ActorPlacement {
  x: number
  z: number
  visible: boolean
  walking: boolean
  /** Direction de marche (rotation Y), si le personnage se déplace. */
  facing: number | null
}

export function actorPlacement(f: FrameData, id: string): ActorPlacement | null {
  const a = spotPosition(f.before, id, f.placements.vehicles)
  const b = spotPosition(f.after, id, f.placements.vehicles)
  const from = a ?? b
  const to = b ?? a
  if (!from || !to) return null
  const k = easeInOut(f.t)
  const dx = to.pos[0] - from.pos[0]
  const dz = to.pos[1] - from.pos[1]
  const opacity = (from.visible ? 1 - k : 0) + (to.visible ? k : 0)
  const walking = Math.hypot(dx, dz) > 0.1 && k > 0 && k < 1
  return {
    x: from.pos[0] + dx * k,
    z: from.pos[1] + dz * k,
    visible: opacity > 0.5,
    walking,
    facing: walking ? Math.atan2(dx, dz) : null,
  }
}
