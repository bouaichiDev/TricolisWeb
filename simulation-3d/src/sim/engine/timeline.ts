/**
 * Rejeu d'un scénario : l'état après l'étape n est obtenu en appliquant, sur
 * une copie de l'état initial, les opérations des étapes 0..n. Les états sont
 * calculés une fois et figés ; revenir en arrière consiste à relire un état
 * déjà calculé, jamais à « défaire » une opération.
 */
import { ROAD_NODES } from '../layout/roads'
import { routeLength } from '../layout/vehiclePath'
import { VEHICLES } from '../data/parties'
import type { Scenario, World } from '../model/types'
import { planStep, type StepPlan } from './choreo/plan'

export const DEFAULT_STEP_MS = 3200

export interface Timeline {
  scenario: Scenario
  initial: World
  frames: World[]
  durations: number[]
  /** Chorégraphie de chaque étape (qui porte, qui scanne, quand). */
  plans: StepPlan[]
}

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o)
    for (const v of Object.values(o)) deepFreeze(v)
  }
  return o
}

function travelDuration(before: World, after: World): number {
  let longest = 0
  for (const [id, v] of Object.entries(after.vehicles)) {
    const from = before.vehicles[id]?.node
    if (!from || from === v.node) continue
    longest = Math.max(longest, routeLength(from, v.node, VEHICLES[id].kind))
  }
  return longest ? 1400 + longest * 85 : 0
}

export function buildTimeline(scenario: Scenario): Timeline {
  const initial = deepFreeze(scenario.initial())
  const frames: World[] = []
  const durations: number[] = []
  const plans: StepPlan[] = []
  let current = initial
  scenario.steps.forEach((step, i) => {
    const next = structuredClone(current) as World
    next.clock = step.clock
    next.scans = []
    next.highlights = []
    next.callouts = []
    for (const op of step.ops) op(next, i)
    for (const v of Object.values(next.vehicles)) {
      if (!ROAD_NODES[v.node]) throw new Error(`${scenario.id} étape ${i} : nœud inconnu ${v.node}`)
    }
    const plan = planStep(step, current, next)
    plans.push(plan)
    durations.push(step.duration ?? Math.max(DEFAULT_STEP_MS, travelDuration(current, next), plan.minDuration))
    frames.push(deepFreeze(next))
    current = next
  })
  return { scenario, initial, frames, durations, plans }
}

const cache = new Map<string, Timeline>()

export function timelineOf(scenario: Scenario): Timeline {
  let t = cache.get(scenario.id)
  if (!t) {
    t = buildTimeline(scenario)
    cache.set(scenario.id, t)
  }
  return t
}

/** État affiché au début de l'étape `index` (avant ses opérations). */
export const frameBefore = (t: Timeline, index: number): World => (index <= 0 ? t.initial : t.frames[index - 1])
export const frameAfter = (t: Timeline, index: number): World => t.frames[Math.max(0, Math.min(index, t.frames.length - 1))]
