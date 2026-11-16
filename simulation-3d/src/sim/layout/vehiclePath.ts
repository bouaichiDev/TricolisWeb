import { ROAD_NODES, shortestPath, type RoadNode } from './roads'

export type VehicleKind = 'truck' | 'van'

/** Position et cap d'un véhicule ; le cap est la rotation Y (avant du modèle = +X). */
export interface Pose {
  x: number
  z: number
  heading: number
}

/** Distance entre l'origine du modèle et son arrière (contre la porte de quai). */
export const REAR_LENGTH: Record<VehicleKind, number> = { truck: 4.2, van: 2.6 }
const LANE_OFFSET = 0.9

const headingOf = (dx: number, dz: number) => Math.atan2(-dz, dx)

function anchor(n: RoadNode, kind: VehicleKind): [number, number] {
  if (!n.dock) return [n.x, n.z]
  const d = REAR_LENGTH[kind] + 0.25
  return [n.x + n.dock.normalX * d, n.z + n.dock.normalZ * d]
}

/** Cap au repos sur un nœud : face à la route pour un quai. */
export function restPose(nodeId: string, kind: VehicleKind): Pose {
  const n = ROAD_NODES[nodeId]
  const [x, z] = anchor(n, kind)
  if (n.dock) return { x, z, heading: headingOf(n.dock.normalX, n.dock.normalZ) }
  return { x, z, heading: nodeId === 'customer-curb' ? Math.PI / 2 : 0 }
}

interface Segment {
  ax: number; az: number; bx: number; bz: number
  length: number
  reverse: boolean
}

const cache = new Map<string, { segments: Segment[]; total: number }>()

function buildRoute(from: string, to: string, kind: VehicleKind) {
  const key = `${from}>${to}>${kind}`
  const hit = cache.get(key)
  if (hit) return hit
  const ids = shortestPath(from, to)
  const segments: Segment[] = []
  for (let i = 0; i < ids.length - 1; i++) {
    const a = ROAD_NODES[ids[i]]
    const b = ROAD_NODES[ids[i + 1]]
    let [ax, az] = anchor(a, kind)
    let [bx, bz] = anchor(b, kind)
    const onRoad = !a.dock && !b.dock && a.z === 0 && b.z === 0
    if (onRoad) {
      const len = Math.hypot(bx - ax, bz - az)
      const ox = (-(bz - az) / len) * LANE_OFFSET
      const oz = ((bx - ax) / len) * LANE_OFFSET
      ax += ox; bx += ox; az += oz; bz += oz
    }
    segments.push({ ax, az, bx, bz, length: Math.hypot(bx - ax, bz - az), reverse: Boolean(b.dock) })
  }
  const route = { segments, total: segments.reduce((s, g) => s + g.length, 0) }
  cache.set(key, route)
  return route
}

/** Longueur d'itinéraire, utile pour régler la durée d'un trajet. */
export function routeLength(from: string, to: string, kind: VehicleKind): number {
  return from === to ? 0 : buildRoute(from, to, kind).total
}

/** Pose à la fraction `t` (0 → 1) du trajet `from` → `to`. */
export function poseAlong(from: string, to: string, kind: VehicleKind, t: number): Pose {
  if (from === to || t <= 0) return restPose(from, kind)
  if (t >= 1) return restPose(to, kind)
  const { segments, total } = buildRoute(from, to, kind)
  let remaining = t * total
  for (let i = 0; i < segments.length; i++) {
    const s = segments[i]
    if (remaining <= s.length || i === segments.length - 1) {
      const k = s.length === 0 ? 1 : Math.min(remaining / s.length, 1)
      const along = k * s.length
      let heading = segHeading(s)
      // Virage adouci : le cap glisse vers celui du tronçon voisin près des jonctions.
      if (i < segments.length - 1 && s.length - along < BLEND) {
        heading = lerpAngle(heading, segHeading(segments[i + 1]), (1 - (s.length - along) / BLEND) * 0.5)
      } else if (i > 0 && along < BLEND) {
        heading = lerpAngle(segHeading(segments[i - 1]), heading, 0.5 + (0.5 * along) / BLEND)
      }
      return { x: s.ax + (s.bx - s.ax) * k, z: s.az + (s.bz - s.az) * k, heading }
    }
    remaining -= s.length
  }
  return restPose(to, kind)
}

const BLEND = 1.6
const segHeading = (s: Segment) => headingOf(s.bx - s.ax, s.bz - s.az) + (s.reverse ? Math.PI : 0)

function lerpAngle(a: number, b: number, k: number) {
  let d = (b - a) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return a + d * k
}
