import { describe, expect, it } from 'vitest'
import { checkTransition, checkWorld } from '../engine/invariants'
import { buildTimeline, frameBefore } from '../engine/timeline'
import { SCENARIOS } from '../scenarios'

describe.each(SCENARIOS.map((s) => [s.id, s] as const))('scénario %s', (_id, scenario) => {
  const timeline = buildTimeline(scenario)

  it('se charge et rejoue toutes ses étapes', () => {
    expect(scenario.steps.length).toBeGreaterThanOrEqual(4)
    expect(timeline.frames).toHaveLength(scenario.steps.length)
    expect(new Set(scenario.steps.map((s) => s.id)).size).toBe(scenario.steps.length)
    for (const d of timeline.durations) expect(d).toBeGreaterThan(0)
  })

  it('respecte les invariants physiques à chaque étape', () => {
    expect(checkWorld(timeline.initial)).toEqual([])
    timeline.frames.forEach((frame, i) => {
      expect({ step: scenario.steps[i].id, errors: checkWorld(frame) }).toEqual({ step: scenario.steps[i].id, errors: [] })
    })
  })

  it('n’enchaîne que des transitions de statut autorisées', () => {
    timeline.frames.forEach((frame, i) => {
      expect({ step: scenario.steps[i].id, errors: checkTransition(frameBefore(timeline, i), frame) })
        .toEqual({ step: scenario.steps[i].id, errors: [] })
    })
  })

  it('suit un colis focal présent dans l’état final', () => {
    expect(timeline.frames.at(-1)!.packages[scenario.focus]).toBeDefined()
  })

  it('date chaque événement de tracking à son étape et vers des objets connus', () => {
    const last = timeline.frames.at(-1)!
    const known = new Set([...Object.keys(last.packages), ...Object.keys(last.pallets), ...Object.keys(last.records), ...Object.keys(last.vehicles)])
    for (const e of last.events) {
      expect(e.step).toBeGreaterThanOrEqual(-1)
      expect(e.step).toBeLessThan(scenario.steps.length)
      for (const id of e.entities) expect(known, `${scenario.id} : ${e.code} → ${id}`).toContain(id)
    }
  })

  it('ne modifie jamais un état déjà calculé (retour arrière fiable)', () => {
    const again = buildTimeline(scenario)
    expect(JSON.parse(JSON.stringify(again.frames))).toEqual(JSON.parse(JSON.stringify(timeline.frames)))
    for (const f of timeline.frames) expect(Object.isFrozen(f.packages)).toBe(true)
  })
})

describe('catalogue', () => {
  it('propose le Happy Flow et les dix scénarios alternatifs', () => {
    expect(SCENARIOS.map((s) => s.id)).toEqual([
      'happy', 'unknown-barcode', 'undeclared', 'damaged', 'missing', 'transfer',
      'failed-delivery', 'return', 'depot-pickup', 'inventory', 'services',
    ])
  })
})
