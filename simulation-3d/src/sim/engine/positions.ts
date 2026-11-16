/**
 * Placement des objets dans la scène pour un instant `t` (0 → 1) de l'étape :
 * interpolation entre l'état avant et l'état après. Fonctions pures.
 *
 * Ordre : véhicules (trajet routier) → palettes → colis, car un colis suit
 * la palette ou le véhicule qui le porte.
 */
import { VEHICLES } from '../data/parties'
import { PLACES, RACK_LOCATIONS, palletSlotOffset, slotPosition, vehicleSlotOffset, type Vec3 } from '../layout/places'
import { poseAlong, type Pose } from '../layout/vehiclePath'
import type { Loc, World } from '../model/types'

export interface Placement {
  pos: Vec3
  heading: number
  opacity: number
  moving: boolean
}

export interface ScenePlacements {
  vehicles: Record<string, Pose>
  pallets: Record<string, Placement>
  packages: Record<string, Placement>
}

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const same = (a: Loc, b: Loc) => JSON.stringify(a) === JSON.stringify(b)

function rotate([x, y, z]: Vec3, heading: number): Vec3 {
  const c = Math.cos(heading)
  const s = Math.sin(heading)
  return [x * c + z * s, y, -x * s + z * c]
}

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

/** Fenêtre d'animation d'un objet parmi `n` qui bougent : déchargement un par un. */
export function staggered(t: number, rank: number, n: number): number {
  if (n <= 1) return easeInOut(clamp01(t))
  const dur = Math.min(1, Math.max(0.32, 1.6 / n))
  const start = (rank * (1 - dur)) / (n - 1)
  return easeInOut(clamp01((t - start) / dur))
}

type Base = { pos: Vec3; heading: number } | null

function containerPlacement(loc: Loc, vehicles: Record<string, Pose>, pallets: Record<string, Placement>, isPallet: boolean): Base {
  switch (loc.kind) {
    case 'none':
      return null
    case 'place': {
      const p = PLACES[loc.place]
      return p ? { pos: slotPosition(p, loc.slot), heading: 0 } : null
    }
    case 'rack': {
      const r = RACK_LOCATIONS[loc.code]
      if (!r) return null
      const dx = isPallet ? 0 : (loc.slot % 3) * 0.6 - 0.6
      return { pos: add(r.position, [dx, 0, 0]), heading: 0 }
    }
    case 'vehicle': {
      const v = vehicles[loc.vehicle]
      if (!v) return null
      const off = vehicleSlotOffset(loc.slot, VEHICLES[loc.vehicle].kind)
      return { pos: add([v.x, 0, v.z], rotate(off, v.heading)), heading: v.heading }
    }
    case 'pallet': {
      const pal = pallets[loc.pallet]
      if (!pal) return null
      return { pos: add(pal.pos, rotate(palletSlotOffset(loc.slot), pal.heading)), heading: pal.heading }
    }
  }
}

function interpolate(from: Base, to: Base, k: number, arc: number, changed: boolean): Placement | null {
  if (!changed) return to ? { ...to, opacity: 1, moving: false } : null
  if (!from && !to) return null
  if (!from) return { ...to!, opacity: k, moving: k < 1 }
  if (!to) return { ...from, opacity: 1 - k, moving: k < 1 }
  const lift = Math.sin(Math.PI * k) * arc
  return {
    pos: [lerp(from.pos[0], to.pos[0], k), lerp(from.pos[1], to.pos[1], k) + lift, lerp(from.pos[2], to.pos[2], k)],
    heading: lerp(from.heading, to.heading, k),
    opacity: 1,
    moving: k > 0 && k < 1,
  }
}

export function computePlacements(before: World, after: World, t: number): ScenePlacements {
  const vehicles: Record<string, Pose> = {}
  for (const [id, v] of Object.entries(after.vehicles)) {
    vehicles[id] = poseAlong(before.vehicles[id]?.node ?? v.node, v.node, VEHICLES[id].kind, easeInOut(clamp01(t)))
  }

  const pallets: Record<string, Placement> = {}
  const palletIds = Object.keys({ ...before.pallets, ...after.pallets })
  const movingPallets = palletIds.filter((id) => !same(before.pallets[id]?.loc ?? { kind: 'none' }, after.pallets[id]?.loc ?? { kind: 'none' }))
  for (const id of palletIds) {
    const a = before.pallets[id]?.loc ?? { kind: 'none' as const }
    const b = after.pallets[id]?.loc ?? { kind: 'none' as const }
    const rank = movingPallets.indexOf(id)
    const k = staggered(t, Math.max(rank, 0), movingPallets.length)
    const placed = interpolate(containerPlacement(a, vehicles, {}, true), containerPlacement(b, vehicles, {}, true), k, 0.5, rank >= 0)
    if (placed) pallets[id] = placed
  }

  const packages: Record<string, Placement> = {}
  const ids = Object.keys({ ...before.packages, ...after.packages })
  const movers = ids.filter((id) => !same(before.packages[id]?.loc ?? { kind: 'none' }, after.packages[id]?.loc ?? { kind: 'none' }))
  for (const id of ids) {
    const a = before.packages[id]?.loc ?? { kind: 'none' as const }
    const b = after.packages[id]?.loc ?? { kind: 'none' as const }
    const rank = movers.indexOf(id)
    const k = staggered(t, Math.max(rank, 0), movers.length)
    const placed = interpolate(containerPlacement(a, vehicles, pallets, false), containerPlacement(b, vehicles, pallets, false), k, 1.1, rank >= 0)
    if (placed) packages[id] = placed
  }
  return { vehicles, pallets, packages }
}

/** Position fixe (fantôme) d'une localisation dans un état donné. */
export function staticPosition(w: World, loc: Loc): Vec3 | null {
  const p = computePlacements(w, w, 1)
  return containerPlacement(loc, p.vehicles, p.pallets, false)?.pos ?? null
}
