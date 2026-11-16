/**
 * Point 3D (et opacité) où afficher chaque étiquette pour l'image courante.
 */
import { locPosition } from '@/sim/engine/positions'
import { PLACES, RACK_LOCATIONS, type Vec3 } from '@/sim/layout/places'
import { actorPlacement } from '../objects/actorPlacement'
import { BOX_SIZE } from '../objects/sizes'
import type { FrameData } from '../simContextValue'
import type { LabelSpec } from './registry'

export interface Anchor { pos: Vec3; opacity: number }

function calloutAnchor(f: FrameData, anchor: string): Vec3 | null {
  const p = f.placements
  if (PLACES[anchor]) {
    const [x, , z] = PLACES[anchor].center
    return [x, 2.1, z]
  }
  if (RACK_LOCATIONS[anchor]) {
    const [x, y, z] = RACK_LOCATIONS[anchor].position
    return [x, y + 1.9, z + 0.4]
  }
  const pkg = p.packages[anchor]
  if (pkg && pkg.opacity > 0.05) return [pkg.pos[0], pkg.pos[1] + 1.3, pkg.pos[2]]
  const ghost = f.after.packages[anchor]?.ghost
  if (ghost) {
    const g = locPosition(ghost, p)
    if (g) return [g[0], g[1] + 1.4, g[2]]
  }
  if (p.pallets[anchor]) {
    const pal = p.pallets[anchor].pos
    return [pal[0], pal[1] + 1.8, pal[2]]
  }
  if (p.vehicles[anchor]) return [p.vehicles[anchor].x, 4.6, p.vehicles[anchor].z]
  return null
}

export function anchorOf(f: FrameData, spec: LabelSpec): Anchor | null {
  const p = f.placements
  switch (spec.kind) {
    case 'package': {
      const pl = p.packages[spec.target]
      const pkg = f.after.packages[spec.target] ?? f.before.packages[spec.target]
      if (!pl || !pkg || pl.opacity < 0.05) return null
      return { pos: [pl.pos[0], pl.pos[1] + BOX_SIZE[pkg.size][1] + 0.35, pl.pos[2]], opacity: pl.opacity }
    }
    case 'ghost': {
      const pkg = f.after.packages[spec.target]
      const g = pkg?.ghost ? locPosition(pkg.ghost, p) : null
      return g ? { pos: [g[0], g[1] + BOX_SIZE[pkg.size][1] + 0.35, g[2]], opacity: 1 } : null
    }
    case 'pallet': {
      const pl = p.pallets[spec.target]
      return pl && pl.opacity > 0.05 ? { pos: [pl.pos[0], pl.pos[1] + 1.2, pl.pos[2]], opacity: pl.opacity } : null
    }
    case 'vehicle': {
      const v = p.vehicles[spec.target]
      return v ? { pos: [v.x, 4.1, v.z], opacity: 1 } : null
    }
    case 'actor': {
      const a = actorPlacement(f, spec.target)
      return a?.visible ? { pos: [a.x, 1.75, a.z], opacity: 1 } : null
    }
    case 'callout': {
      const pos = calloutAnchor(f, spec.target)
      return pos ? { pos, opacity: Math.min(Math.max((f.t - 0.15) / 0.25, 0), 1) } : null
    }
  }
}
