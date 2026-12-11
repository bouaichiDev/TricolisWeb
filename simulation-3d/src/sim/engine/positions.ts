/**
 * Placement des objets dans la scène pour un instant `t` (0 → 1) de l'étape :
 * interpolation entre l'état avant et l'état après. Fonctions pures.
 *
 * Ordre : véhicules (trajet routier) → palettes → colis → personnages, car
 * un colis suit la palette, le véhicule ou la personne qui le porte. Avec un
 * plan d'étape, un colis attend son porteur puis suit le geste.
 */
import { VEHICLES } from '../data/parties'
import type { Vec3 } from '../layout/places'
import { poseAlong, type Pose } from '../layout/vehiclePath'
import type { Loc, Step, World } from '../model/types'
import { along, carryPath, carryRange, type Path } from './carryPath'
import { actorsAt, type ActorPose } from './choreo/actors'
import type { StepPlan, Task } from './choreo/plan'
import { containerPlacement, type Base } from './containers'

export interface Placement {
  pos: Vec3
  heading: number
  opacity: number
  moving: boolean
  /** Direction du déplacement en cours (cap Y), pour orienter le porteur. */
  travel: number | null
}

/** Mouvement manipulé en cours : chemin, avancement et portion portée. */
export interface Motion { path: Path; k: number; range: [number, number]; task: Task }

export interface ScenePlacements {
  vehicles: Record<string, Pose>
  pallets: Record<string, Placement>
  packages: Record<string, Placement>
  actors: Record<string, ActorPose>
  motions: Record<string, Motion>
}

export interface StepContext { plan: StepPlan; step?: Step }

export const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)
const lerp = (a: number, b: number, k: number) => a + (b - a) * k
const same = (a: Loc, b: Loc) => JSON.stringify(a) === JSON.stringify(b)
const NONE: Loc = { kind: 'none' }

/** Fenêtre d'animation d'un objet parmi `n` qui bougent sans porteur. */
export function staggered(t: number, rank: number, n: number): number {
  if (n <= 1) return easeInOut(clamp01(t))
  const dur = Math.min(1, Math.max(0.32, 1.6 / n))
  const start = (rank * (1 - dur)) / (n - 1)
  return easeInOut(clamp01((t - start) / dur))
}

/**
 * Profil de vitesse trapézoïdal (accélère sur 20 %, palier, freine sur 20 %) :
 * la vitesse de pointe ne dépasse la moyenne que de 25 %, au lieu de ×3 pour
 * un easing cubique — un porteur ne se met pas à courir au milieu du trajet.
 */
export function trapezoid(k: number, ramp = 0.2): number {
  const x = clamp01(k)
  const v = 1 / (1 - ramp)
  if (x < ramp) return (v * x * x) / (2 * ramp)
  if (x > 1 - ramp) return 1 - (v * (1 - x) ** 2) / (2 * ramp)
  return v * (x - ramp / 2)
}

/** Avancement de la manutention d'une tâche : nul pendant l'approche. */
export function taskProgress(task: Task, t: number): number {
  const w = task.b - task.a
  return trapezoid((t - (task.a + task.approach * w)) / ((1 - task.approach) * w))
}

function interpolate(from: Base | null, to: Base | null, k: number, changed: boolean, task?: Task): { placed: Placement | null; motion?: Motion } {
  if (!changed) return { placed: to ? { pos: to.pos, heading: to.heading, opacity: 1, moving: false, travel: null } : null }
  if (!from && !to) return { placed: null }
  if (!from) return { placed: { pos: to!.pos, heading: to!.heading, opacity: k, moving: k < 1, travel: null } }
  if (!to) return { placed: { pos: from.pos, heading: from.heading, opacity: 1 - k, moving: k < 1, travel: null } }
  const path = carryPath(from.pos, from.access, to.pos, to.access)
  const motion = task ? { path, k, range: carryRange(path, from.access.length), task } : undefined
  if (k <= 0) return { placed: { pos: from.pos, heading: from.heading, opacity: 1, moving: false, travel: null }, motion }
  if (k >= 1) return { placed: { pos: to.pos, heading: to.heading, opacity: 1, moving: false, travel: null }, motion }
  const { pos, travel } = along(path, k)
  return { placed: { pos, heading: lerp(from.heading, to.heading, k), opacity: 1, moving: true, travel }, motion }
}

function place(
  kind: Task['kind'], ids: string[], before: (id: string) => Loc, after: (id: string) => Loc, t: number,
  resolve: (loc: Loc) => Base | null, plan: StepPlan | undefined, motions: Record<string, Motion>,
): Record<string, Placement> {
  const movers = ids.filter((id) => !same(before(id), after(id)))
  const free = movers.filter((id) => !plan?.tasks.some((task) => task.kind === kind && task.id === id))
  const out: Record<string, Placement> = {}
  for (const id of ids) {
    const task = plan?.tasks.find((x) => x.kind === kind && x.id === id)
    const rank = free.indexOf(id)
    const k = task ? taskProgress(task, t) : staggered(t, Math.max(rank, 0), free.length)
    const { placed, motion } = interpolate(resolve(before(id)), resolve(after(id)), k, movers.includes(id), task)
    if (placed) out[id] = placed
    if (motion) motions[id] = motion
  }
  return out
}

export function computePlacements(before: World, after: World, t: number, ctx?: StepContext): ScenePlacements {
  const vehicles: Record<string, Pose> = {}
  for (const [id, v] of Object.entries(after.vehicles)) {
    vehicles[id] = poseAlong(before.vehicles[id]?.node ?? v.node, v.node, VEHICLES[id].kind, easeInOut(clamp01(t)))
  }
  const motions: Record<string, Motion> = {}
  const palletIds = Object.keys({ ...before.pallets, ...after.pallets })
  const pallets = place('pallet', palletIds, (id) => before.pallets[id]?.loc ?? NONE, (id) => after.pallets[id]?.loc ?? NONE, t,
    (loc) => containerPlacement(loc, vehicles, {}, 'pallet'), ctx?.plan, motions)
  const ids = Object.keys({ ...before.packages, ...after.packages })
  const packages = place('package', ids, (id) => before.packages[id]?.loc ?? NONE, (id) => after.packages[id]?.loc ?? NONE, t,
    (loc) => containerPlacement(loc, vehicles, pallets, 'package'), ctx?.plan, motions)
  const partial = { vehicles, pallets, packages, motions }
  return { ...partial, actors: actorsAt(before, after, t, partial, ctx) }
}

/** Position d'une localisation à partir des placements déjà calculés de l'image. */
export function locPosition(loc: Loc, p: Pick<ScenePlacements, 'vehicles' | 'pallets'>): Vec3 | null {
  return containerPlacement(loc, p.vehicles, p.pallets, 'package')?.pos ?? null
}
