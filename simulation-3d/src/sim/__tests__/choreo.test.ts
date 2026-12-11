import { describe, expect, it } from 'vitest'
import { computePlacements } from '../engine/positions'
import { buildTimeline, frameBefore } from '../engine/timeline'
import { SCENARIOS } from '../scenarios'
import { happyFlow } from '../scenarios/happy'

const SAMPLES = 120

describe.each(SCENARIOS.map((s) => [s.id, s] as const))('chorégraphie — %s', (_id, scenario) => {
  const tl = buildTimeline(scenario)

  it('un colis manipulé est toujours tenu, dans les mains de son porteur pendant le port', () => {
    tl.frames.forEach((after, i) => {
      const ctx = { plan: tl.plans[i], step: scenario.steps[i] }
      for (let s = 0; s <= SAMPLES; s++) {
        const p = computePlacements(frameBefore(tl, i), after, s / SAMPLES, ctx)
        for (const task of ctx.plan.tasks.filter((x) => x.kind === 'package')) {
          const box = p.packages[task.id]
          const actor = p.actors[task.actor]
          if (!box?.moving) continue
          const where = `${scenario.steps[i].id} ${task.id} t=${(s / SAMPLES).toFixed(2)}`
          expect(actor, where).toBeDefined()
          expect(['pick', 'carry', 'put', 'scan'], where).toContain(actor.posture)
          if (actor.posture === 'carry') {
            expect(Math.hypot(box.pos[0] - actor.x, box.pos[2] - actor.z), where).toBeLessThan(0.8)
            expect(box.pos[1], where).toBeGreaterThan(0.5)
          }
        }
      }
    })
  })

  it('aucun personnage ne se téléporte', () => {
    tl.frames.forEach((after, i) => {
      const ctx = { plan: tl.plans[i], step: scenario.steps[i] }
      let last = computePlacements(frameBefore(tl, i), after, 0, ctx).actors
      for (let s = 1; s <= SAMPLES; s++) {
        const now = computePlacements(frameBefore(tl, i), after, s / SAMPLES, ctx).actors
        for (const [id, a] of Object.entries(now)) {
          const b = last[id]
          if (!b || !a.visible || !b.visible) continue
          expect(Math.hypot(a.x - b.x, a.z - b.z), `${scenario.steps[i].id} ${id} t=${(s / SAMPLES).toFixed(2)}`).toBeLessThan(1.3)
        }
        last = now
      }
    })
  })

  it('chaque scan est fait par une personne visible', () => {
    tl.frames.forEach((after, i) => {
      const ctx = { plan: tl.plans[i], step: scenario.steps[i] }
      for (const cue of ctx.plan.scans) {
        const p = computePlacements(frameBefore(tl, i), after, cue.at, ctx)
        expect(p.actors[cue.actor]?.visible, `${scenario.steps[i].id} ${cue.id} par ${cue.actor}`).toBe(true)
      }
    })
  })
})

describe('chorégraphie du Happy Flow', () => {
  const tl = buildTimeline(happyFlow)
  const at = (id: string) => happyFlow.steps.findIndex((s) => s.id === id)

  it('le chauffeur décharge et le magasinier scanne à la réception', () => {
    const plan = tl.plans[at('reception-scan')]
    expect(new Set(plan.tasks.map((x) => x.actor))).toEqual(new Set(['drv-karim']))
    expect(new Set(plan.scans.map((x) => x.actor))).toEqual(new Set(['clk-lucas']))
  })

  it('la palette part en A-01 au transpalette, conduit par le magasinier', () => {
    expect(tl.plans[at('putaway')].tasks).toMatchObject([{ kind: 'pallet', id: 'PAL-1', actor: 'clk-lucas', equipment: 'jack' }])
  })

  it('une étape avec trois colis à porter dure assez longtemps pour être lisible', () => {
    expect(tl.durations[at('pickup-load')]).toBeGreaterThan(5000)
  })
})
