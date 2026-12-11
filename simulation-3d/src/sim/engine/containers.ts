/**
 * Position d'un objet dans son contenant (lieu, emplacement, véhicule,
 * palette) et points d'accès pour l'en sortir ou l'y poser.
 */
import { VEHICLES } from '../data/parties'
import { PLACES, RACK_LOCATIONS, palletSlotOffset, slotPosition, vehicleSlotOffset, type Vec3 } from '../layout/places'
import { REAR_LENGTH, type Pose } from '../layout/vehiclePath'
import type { Loc } from '../model/types'
import { add, CARRY_HEIGHT, rotate } from './carryPath'

export interface Base { pos: Vec3; heading: number; access: Vec3[] }
export type CarryKind = keyof typeof CARRY_HEIGHT

export interface PlacedLike { pos: Vec3; heading: number }

export function containerPlacement(loc: Loc, vehicles: Record<string, Pose>, pallets: Record<string, PlacedLike>, kind: CarryKind): Base | null {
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
        access: [at(-rear + 0.35, local[1], 0), at(-rear - 0.5, 0.95, 0), at(-rear - 1.1, h, 0)],
      }
    }
    case 'pallet': {
      const pal = pallets[loc.pallet]
      if (!pal) return null
      const pos = add(pal.pos, rotate(palletSlotOffset(loc.slot), pal.heading))
      return { pos, heading: pal.heading, access: [[pos[0], Math.max(pos[1] + 0.3, h), pos[2]]] }
    }
  }
}
