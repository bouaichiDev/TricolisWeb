/**
 * Placement des objets dans la scène pour un instant `t` (0 → 1) de l'étape :
 * interpolation entre l'état avant et l'état après. Fonctions pures.
 *
 * Ordre : véhicules (trajet routier) → palettes → colis, car un colis suit
 * la palette ou le véhicule qui le porte. Les déplacements suivent des
 * trajectoires de manutention réalistes (`carryPath`).
 */
import { VEHICLES } from '../data/parties'
import { PLACES, RACK_LOCATIONS, palletSlotOffset, slotPosition, vehicleSlotOffset, type Vec3 } from '../layout/places'
import { poseAlong, REAR_LENGTH, type Pose } from '../layout/vehiclePath'
import type { Loc, World } from '../model/types'
import { add, along, CARRY_HEIGHT, carryPath, rotate } from './carryPath'

export interface Placement {
  pos: Vec3
  heading: number
  opacity: number
  moving: boolean
  /** Direction du déplacement en cours (cap Y), pour orienter le porteur. */
  travel: number | null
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

/** Fenêtre d'animation d'un objet parmi `n` qui bougent : déchargement un par un. */
export function staggered(t: number, rank: number, n: number): number {
  if (n <= 1) return easeInOut(clamp01(t))
  const dur = Math.min(1, Math.max(0.32, 1.6 / n))
  const start = (rank * (1 - dur)) / (n - 1)
  return easeInOut(clamp01((t - start) / dur))
}

interface Base { pos: Vec3; heading: number; access: Vec3[] }
type Kind = keyof typeof CARRY_HEIGHT

function containerPlacement(loc: Loc, vehicles: Record<string, Pose>, pallets: Record<string, Placement>, kind: Kind): Base | null {
  const h = CARRY_HEIGHT[kind]
  switch (loc.kind) {
    case 'none':
      return null
    case 'place': {
      const p = PLACES[loc.place]
      if (!p) return null
      const pos = slotPosition(p, loc.slot)
      return { pos, heading: 0, access: [[pos[0], h, pos[2]]] }
    }
    case 'rack': {
      const r = RACK_LOCATIONS[loc.code]
      if (!r) return null
      const pos = add(r.position, [kind === 'pallet' ? 0 : (loc.slot % 3) * 0.6 - 0.6, 0, 0])
      const front: Vec3 = [pos[0], pos[1], pos[2] + r.facing * 1.6]
      return { pos, heading: 0, access: [front, [front[0], h, front[2]]] }
    }
    case 'vehicle': {
      const v = vehicles[loc.vehicle]
      if (!v) return null
      const vk = VEHICLES[loc.vehicle].kind
      const local = vehicleSlotOffset(loc.slot, vk)
      const at = (x: number, y: number, z: number): Vec3 => add([v.x, 0, v.z], rotate([x, y, z], v.heading))
      const rear = REAR_LENGTH[vk]
      return {
        pos: at(...local),
        heading: v.heading,
        access: [at(-rear + 0.35, local[1], 0), at(-rear - 0.9, 0.95, 0), at(-rear - 1.6, h, 0)],
      }
    }
    case 'pallet': {
      const pal = pallets[loc.pallet]
      if (!pal) return null
      const pos = add(pal.pos, rotate(palletSlotOffset(loc.slot), pal.heading))
      return { pos, heading: pal.heading, access: [[pos[0], pos[1] + 0.35, pos[2]]] }
    }
  }
}

function interpolate(from: Base | null, to: Base | null, k: number, changed: boolean): Placement | null {
  if (!changed) return to ? { pos: to.pos, heading: to.heading, opacity: 1, moving: false, travel: null } : null
  if (!from && !to) return null
  if (!from) return { pos: to!.pos, heading: to!.heading, opacity: k, moving: k < 1, travel: null }
  if (!to) return { pos: from.pos, heading: from.heading, opacity: 1 - k, moving: k < 1, travel: null }
  if (k <= 0) return { pos: from.pos, heading: from.heading, opacity: 1, moving: false, travel: null }
  if (k >= 1) return { pos: to.pos, heading: to.heading, opacity: 1, moving: false, travel: null }
  const { pos, travel } = along(carryPath(from.pos, from.access, to.pos, to.access), k)
  return { pos, heading: lerp(from.heading, to.heading, k), opacity: 1, moving: true, travel }
}

function place<T extends string>(
  ids: T[], before: (id: T) => Loc, after: (id: T) => Loc, t: number,
  resolve: (loc: Loc) => Base | null,
): Record<string, Placement> {
  const movers = ids.filter((id) => !same(before(id), after(id)))
  const out: Record<string, Placement> = {}
  for (const id of ids) {
    const rank = movers.indexOf(id)
    const k = staggered(t, Math.max(rank, 0), movers.length)
    const placed = interpolate(resolve(before(id)), resolve(after(id)), k, rank >= 0)
    if (placed) out[id] = placed
  }
  return out
}

const NONE: Loc = { kind: 'none' }

export function computePlacements(before: World, after: World, t: number): ScenePlacements {
  const vehicles: Record<string, Pose> = {}
  for (const [id, v] of Object.entries(after.vehicles)) {
    vehicles[id] = poseAlong(before.vehicles[id]?.node ?? v.node, v.node, VEHICLES[id].kind, easeInOut(clamp01(t)))
  }
  const palletIds = Object.keys({ ...before.pallets, ...after.pallets })
  const pallets = place(palletIds, (id) => before.pallets[id]?.loc ?? NONE, (id) => after.pallets[id]?.loc ?? NONE, t,
    (loc) => containerPlacement(loc, vehicles, {}, 'pallet'))
  const ids = Object.keys({ ...before.packages, ...after.packages })
  const packages = place(ids, (id) => before.packages[id]?.loc ?? NONE, (id) => after.packages[id]?.loc ?? NONE, t,
    (loc) => containerPlacement(loc, vehicles, pallets, 'package'))
  return { vehicles, pallets, packages }
}

/** Position d'une localisation à partir des placements déjà calculés de l'image. */
export function locPosition(loc: Loc, p: ScenePlacements): Vec3 | null {
  return containerPlacement(loc, p.vehicles, p.pallets, 'package')?.pos ?? null
}
