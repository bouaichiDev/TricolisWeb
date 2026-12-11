/**
 * Plan d'une étape : chaque colis déplacé est porté par une personne, chaque
 * palette est déplacée au transpalette (au sol) ou au chariot élévateur (en
 * hauteur). Les tâches d'une même personne s'enchaînent ; chaque scan est
 * calé sur le geste (avant de soulever, ou à la dépose).
 */
import { RACK_LOCATIONS, PLACES, slotPosition } from '../../layout/places'
import { SPOTS } from '../../layout/spots'
import { REAR_LENGTH, restPose } from '../../layout/vehiclePath'
import { rotate } from '../carryPath'
import { VEHICLES } from '../../data/parties'
import type { Loc, Step, World } from '../../model/types'
import { crewOf } from './crew'

export interface Task {
  kind: 'package' | 'pallet'
  id: string
  actor: string
  /** Fenêtre de la tâche dans l'étape (0 → 1) ; approche puis manutention. */
  a: number
  b: number
  /** Part de la fenêtre passée à rejoindre l'objet (selon les distances). */
  approach: number
  equipment?: 'jack' | 'forklift'
}

export interface ScanCue { id: string; actor: string; at: number }

export interface StepPlan {
  tasks: Task[]
  scans: ScanCue[]
  /** Durée minimale (ms à ×1) pour que les gestes restent lisibles. */
  minDuration: number
}

/** Vitesse de marche simulée (m/s, en accéléré) et temps de prise + dépose (s). */
const WALK = 2.0
const HANDLE = 1.6
const WORK_END = 0.88
const same = (a: Loc, b: Loc) => JSON.stringify(a) === JSON.stringify(b)

function approx(w: World, loc: Loc): [number, number, number] | null {
  switch (loc.kind) {
    case 'place': return slotPosition(PLACES[loc.place], loc.slot)
    case 'rack': return RACK_LOCATIONS[loc.code]?.position ?? null
    case 'vehicle': {
      // Point d'accès : derrière les portes arrière.
      const v = w.vehicles[loc.vehicle]
      const kind = VEHICLES[loc.vehicle].kind
      const p = v ? restPose(v.node, kind) : null
      if (!p) return null
      const [x, , z] = rotate([-REAR_LENGTH[kind] - 1.1, 0, 0], p.heading)
      return [p.x + x, 1, p.z + z]
    }
    case 'pallet': {
      const pal = w.pallets[loc.pallet]
      return pal ? approx(w, pal.loc) : null
    }
    default: return null
  }
}

function actorStart(w: World, id: string): [number, number, number] | null {
  const s = w.actors[id]?.spot
  if (!s || s === 'hidden') return null
  if (s.startsWith('vehicle:')) {
    const v = w.vehicles[s.slice(8)]
    const kind = VEHICLES[s.slice(8)].kind
    const p = v ? restPose(v.node, kind) : null
    if (!p) return null
    const [x, , z] = rotate([0.9, 0, -(kind === 'truck' ? 1.7 : 1.55)], p.heading)
    return [p.x + x, 0, p.z + z]
  }
  return SPOTS[s] ?? null
}

const flat = (a: [number, number, number] | null, b: [number, number, number] | null) => (a && b ? Math.hypot(a[0] - b[0], a[2] - b[2]) : 4)

const handled = (a: Loc, b: Loc) => a.kind !== 'none' && b.kind !== 'none'
  && !(a.kind === 'vehicle' && b.kind === 'vehicle') && !(a.kind === 'pallet' && b.kind === 'pallet' && a.pallet === b.pallet)

export function planStep(step: Step | undefined, before: World, after: World): StepPlan {
  const firstMover = [...Object.keys(after.pallets).map((id) => before.pallets[id]?.loc && !same(before.pallets[id].loc, after.pallets[id].loc) ? before.pallets[id].loc : null),
    ...Object.keys(after.packages).map((id) => before.packages[id]?.loc && !same(before.packages[id].loc, after.packages[id].loc) ? before.packages[id].loc : null)]
    .find((l): l is Loc => Boolean(l && l.kind !== 'none'))
  const source = firstMover ? approx(before, firstMover) : null
  const crew = crewOf(step, before, after, (id) => (source ? flat(actorStart(before, id) ?? actorStart(after, id), source) : 0))
  const raw: Array<Omit<Task, 'a' | 'b' | 'approach'> & { from: [number, number, number] | null; to: [number, number, number] | null }> = []

  for (const id of Object.keys(after.pallets)) {
    const a = before.pallets[id]?.loc
    const b = after.pallets[id].loc
    if (!a || same(a, b) || !handled(a, b) || !crew.operator) continue
    const pa = approx(before, a)
    const pb = approx(after, b)
    const high = (pa?.[1] ?? 0) > 0.5 || (pb?.[1] ?? 0) > 0.5 || a.kind === 'vehicle' || b.kind === 'vehicle'
    raw.push({ kind: 'pallet', id, actor: crew.operator, equipment: high ? 'forklift' : 'jack', from: pa, to: pb })
  }
  for (const id of Object.keys(after.packages)) {
    const a = before.packages[id]?.loc
    const b = after.packages[id].loc
    if (!a || same(a, b) || !handled(a, b) || !crew.carrier) continue
    const pa = approx(before, a)
    const pb = approx(after, b)
    raw.push({ kind: 'package', id, actor: crew.carrier, from: pa, to: pb })
  }

  const tasks: Task[] = []
  let minDuration = 0
  const byActor = new Map<string, typeof raw>()
  for (const r of raw) byActor.set(r.actor, [...(byActor.get(r.actor) ?? []), r])
  for (const [actor, list] of byActor) {
    let prev = actorStart(before, actor)
    const legs = list.map((r) => {
      const approach = flat(prev, r.from)
      const carry = flat(r.from, r.to)
      prev = r.to
      return { approach: approach / WALK + 0.5, work: carry / WALK + HANDLE }
    })
    const seconds = legs.reduce((x, l) => x + l.approach + l.work, 0) / WORK_END
    let cursor = 0
    list.forEach((r, i) => {
      const span = ((legs[i].approach + legs[i].work) / seconds)
      tasks.push({ kind: r.kind, id: r.id, actor: r.actor, equipment: r.equipment, a: cursor, b: cursor + span, approach: legs[i].approach / (legs[i].approach + legs[i].work) })
      cursor += span
    })
    minDuration = Math.max(minDuration, seconds * 1000)
  }

  const scans: ScanCue[] = []
  const loose = after.scans.filter((id) => !tasks.some((t) => t.id === id))
  for (const id of after.scans) {
    const task = tasks.find((t) => t.id === id)
    const scanner = crew.scanner ?? task?.actor
    if (!scanner) continue
    if (task) {
      const w = task.b - task.a
      scans.push({ id, actor: scanner, at: scanner === task.actor ? task.a + w * (task.approach + 0.03) : task.b - w * 0.08 })
    } else {
      const i = loose.indexOf(id)
      scans.push({ id, actor: scanner, at: 0.12 + ((i + 0.5) / loose.length) * 0.76 })
    }
  }
  return { tasks, scans, minDuration }
}
