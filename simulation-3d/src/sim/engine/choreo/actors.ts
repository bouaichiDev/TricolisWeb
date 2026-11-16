/**
 * Position, orientation et posture de chaque personnage à l'instant `t`.
 * Un porteur enchaîne ses tâches : il rejoint l'objet, le prend, le porte
 * devant lui, le dépose ; le colis est toujours dans ses mains pendant le
 * port. Un chauffeur descend et remonte par la portière de la cabine.
 */
import { ACTORS, VEHICLES } from '../../data/parties'
import { SPOTS } from '../../layout/spots'
import type { Vec3 } from '../../layout/places'
import type { Pose } from '../../layout/vehiclePath'
import type { World } from '../../model/types'
import { along, rotate } from '../carryPath'
import { trapezoid as ease, type Motion, type Placement, type StepContext } from '../positions'
import type { Task } from './plan'

export type Posture = 'idle' | 'walk' | 'pick' | 'carry' | 'put' | 'scan' | 'push' | 'sign' | 'present'

export interface ActorPose {
  x: number
  z: number
  /** Rotation Y du personnage (avant = +Z). */
  facing: number
  visible: boolean
  posture: Posture
  /** Point regardé ou visé (scan, signature). */
  target: Vec3 | null
  /** Transpalette manœuvré : orientation (cap XZ) de la poussée. */
  jack: { pallet: string; dir: [number, number] } | null
}

interface Partial { vehicles: Record<string, Pose>; pallets: Record<string, Placement>; packages: Record<string, Placement>; motions: Record<string, Motion> }
type P2 = [number, number]

const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const face = (dx: number, dz: number, fallback = 0) => (Math.hypot(dx, dz) < 1e-4 ? fallback : Math.atan2(dx, dz))
const norm = ([x, z]: P2): P2 => { const l = Math.hypot(x, z) || 1; return [x / l, z / l] }
const mix = (a: P2, b: P2, k: number): P2 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]

/** Point de descente côté conducteur (gauche du véhicule). */
function cabDoor(v: Pose, vehicleId: string): P2 {
  const w = VEHICLES[vehicleId].kind === 'truck' ? 2.3 : 2.0
  const [x, , z] = rotate([0.9, 0, -(w / 2 + 0.55)], v.heading)
  return [v.x + x, v.z + z]
}

function spot(w: World, id: string, vehicles: Record<string, Pose>): { p: P2; visible: boolean } | null {
  const s = w.actors[id]?.spot
  if (!s || s === 'hidden') return null
  if (s.startsWith('vehicle:')) {
    const v = vehicles[s.slice(8)]
    return v ? { p: cabDoor(v, s.slice(8)), visible: false } : null
  }
  const at = SPOTS[s]
  return at ? { p: [at[0], at[2]], visible: s !== 'customer-inside' } : null
}

/** Où se tenir pour manipuler l'objet de la tâche, à l'avancement `k`. */
function workStance(task: Task, m: Motion, pallets: Record<string, Placement>): { p: P2; dir: P2; posture: Posture; hidden?: boolean; jackDir?: P2 } {
  const a = along(m.path, m.range[0]).pos
  const b = along(m.path, m.range[1]).pos
  const carry = norm([b[0] - a[0], b[2] - a[2]])
  if (task.kind === 'pallet') {
    const pal = pallets[task.id]?.pos ?? m.path[0]
    const end = m.path[m.path.length - 1]
    const enter = norm([end[0] - b[0], end[2] - b[2]])
    const dir = m.k > m.range[1] - 0.04 ? norm(mix(carry, enter, clamp01((m.k - m.range[1] + 0.04) / 0.08))) : carry
    if (task.equipment === 'forklift') return { p: [pal[0] - dir[0] * 1.2, pal[2] - dir[1] * 1.2], dir, posture: 'idle', hidden: m.k > 0 && m.k < 1 }
    return { p: [pal[0] - dir[0] * 1.55, pal[2] - dir[1] * 1.55], dir, posture: 'push', jackDir: dir }
  }
  const box = along(m.path, m.k).pos
  if (m.k < m.range[0]) return { p: [a[0] - carry[0] * 0.45, a[2] - carry[1] * 0.45], dir: carry, posture: 'pick' }
  if (m.k > m.range[1]) return { p: [b[0] - carry[0] * 0.45, b[2] - carry[1] * 0.45], dir: carry, posture: 'put' }
  return { p: [box[0] - carry[0] * 0.45, box[2] - carry[1] * 0.45], dir: carry, posture: 'carry' }
}

function idleFacing(p: P2, part: Partial): number {
  let best: { d: number; to: Vec3 } | null = null
  for (const pl of Object.values(part.packages)) {
    if (!pl.moving) continue
    const d = Math.hypot(pl.pos[0] - p[0], pl.pos[2] - p[1])
    if (d < 9 && (!best || d < best.d)) best = { d, to: pl.pos }
  }
  return best ? face(best.to[0] - p[0], best.to[2] - p[1]) : 0
}

export function actorsAt(before: World, after: World, t: number, part: Partial, ctx?: StepContext): Record<string, ActorPose> {
  const out: Record<string, ActorPose> = {}
  const tasks = ctx?.plan.tasks ?? []
  for (const id of Object.keys(ACTORS)) {
    const from = spot(before, id, part.vehicles)
    const to = spot(after, id, part.vehicles)
    if (!from && !to) continue
    const start = from ?? to!
    const end = to ?? from!
    const mine = tasks.filter((x) => x.actor === id && part.motions[x.id])
    let pose: ActorPose | null = null
    let prev: P2 = start.p
    for (const task of mine) {
      const m = part.motions[task.id]
      const workStart = task.a + task.approach * (task.b - task.a)
      const startStance = workStance(task, { ...m, k: 0 }, part.pallets)
      if (t <= workStart && t >= task.a) {
        const k = ease(clamp01((t - task.a) / (workStart - task.a)))
        const p = mix(prev, startStance.p, k)
        const walking = k > 0 && k < 1 && Math.hypot(startStance.p[0] - prev[0], startStance.p[1] - prev[1]) > 0.2
        pose = { x: p[0], z: p[1], facing: walking ? face(startStance.p[0] - prev[0], startStance.p[1] - prev[1]) : face(...startStance.dir), visible: true, posture: walking ? 'walk' : 'idle', target: null, jack: null }
        break
      }
      if (t > workStart && t <= task.b) {
        const s = workStance(task, m, part.pallets)
        pose = { x: s.p[0], z: s.p[1], facing: face(...s.dir), visible: !s.hidden, posture: s.posture, target: part.packages[task.id]?.pos ?? null, jack: s.jackDir ? { pallet: task.id, dir: s.jackDir } : null }
        break
      }
      prev = workStance(task, { ...m, k: 1 }, part.pallets).p
    }
    if (!pose) {
      const begin = mine.length ? mine[mine.length - 1].b : 0
      const lead = mine.length || start.visible ? 0 : 0.12
      const k = ease(clamp01((t - begin - lead) / Math.max(1 - begin - lead, 0.01)))
      const origin = mine.length ? prev : start.p
      const p = mix(origin, end.p, k)
      const moving = Math.hypot(end.p[0] - origin[0], end.p[1] - origin[1]) > 0.2
      const visible = mine.length ? (end.visible || k < 0.97) : (start.visible && end.visible) || (!start.visible && end.visible && t > lead) || (start.visible && !end.visible && k < 0.97)
      const walking = moving && k > 0 && k < 1
      pose = { x: p[0], z: p[1], facing: walking ? face(end.p[0] - origin[0], end.p[1] - origin[1]) : idleFacing(p, part), visible, posture: walking ? 'walk' : 'idle', target: null, jack: null }
    }
    out[id] = pose
  }
  applyCues(out, t, part, ctx)
  return out
}

/** Gestes ponctuels : scan (posture, regard vers l'objet), signature. */
function applyCues(out: Record<string, ActorPose>, t: number, part: Partial, ctx?: StepContext) {
  for (const cue of ctx?.plan.scans ?? []) {
    const a = out[cue.actor]
    const target = part.packages[cue.id]?.pos ?? part.pallets[cue.id]?.pos
    if (!a || !a.visible || !target || Math.abs(t - cue.at) > 0.06) continue
    out[cue.actor] = { ...a, posture: a.posture === 'carry' ? 'carry' : 'scan', target: [target[0], target[1] + 0.2, target[2]], facing: face(target[0] - a.x, target[2] - a.z, a.facing) }
  }
  if (ctx?.step?.panel?.kind !== 'pod' || t < 0.08 || t > 0.94) return
  const visible = Object.entries(out).filter(([, a]) => a.visible)
  const signer = visible.find(([id]) => id === 'rcp-client')
  if (!signer) return
  const helper = visible.filter(([id]) => id !== 'rcp-client').sort(([, a], [, b]) => Math.hypot(a.x - signer[1].x, a.z - signer[1].z) - Math.hypot(b.x - signer[1].x, b.z - signer[1].z))[0]
  if (!helper) return
  const [s, h] = [signer[1], helper[1]]
  out[signer[0]] = { ...s, posture: 'sign', facing: face(h.x - s.x, h.z - s.z), target: [h.x, 1.1, h.z] }
  out[helper[0]] = { ...h, posture: 'present', facing: face(s.x - h.x, s.z - h.z), target: [s.x, 1.1, s.z] }
}
