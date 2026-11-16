import { describe, expect, it } from 'vitest'
import { shortestPath } from '../layout/roads'
import { poseAlong, restPose } from '../layout/vehiclePath'
import { computePlacements } from '../engine/positions'
import { buildTimeline, frameBefore } from '../engine/timeline'
import { SCENARIOS } from '../scenarios'
import { happyFlow } from '../scenarios/happy'

const close = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6)

describe('réseau routier', () => {
  it('trouve un itinéraire entre tous les quais', () => {
    expect(shortestPath('shipper-dock', 'depotA-in')).toEqual(['shipper-dock', 'j-shipper', 'j-depotA-in', 'depotA-in'])
    expect(shortestPath('depotA-out', 'depotB-in').at(-1)).toBe('depotB-in')
  })

  it('pose le véhicule au repos en début et fin de trajet', () => {
    const a = restPose('parking-1', 'truck')
    const b = restPose('shipper-dock', 'truck')
    expect(poseAlong('parking-1', 'shipper-dock', 'truck', 0)).toEqual(a)
    expect(poseAlong('parking-1', 'shipper-dock', 'truck', 1)).toEqual(b)
    const mid = poseAlong('parking-1', 'shipper-dock', 'truck', 0.5)
    expect(mid.x).toBeLessThan(a.x)
    expect(mid.x).toBeGreaterThan(b.x)
  })
})

describe('placements interpolés', () => {
  const t = buildTimeline(happyFlow)
  const linehaul = happyFlow.steps.findIndex((s) => s.id === 'linehaul')

  it('un colis à bord suit le camion pendant le trajet', () => {
    const before = frameBefore(t, linehaul)
    const after = t.frames[linehaul]
    for (const k of [0.2, 0.5, 0.8]) {
      const p = computePlacements(before, after, k)
      const truck = p.vehicles['VH-01']
      const box = p.packages['PKG-001']
      expect(Math.hypot(box.pos[0] - truck.x, box.pos[2] - truck.z)).toBeLessThan(5)
      expect(box.opacity).toBe(1)
    }
  })

  it('l’état à t = 1 d’une étape est celui au début de la suivante', () => {
    for (let i = 0; i < t.frames.length - 1; i++) {
      const end = computePlacements(frameBefore(t, i), t.frames[i], 1)
      const next = computePlacements(t.frames[i], t.frames[i + 1], 0)
      for (const [id, pl] of Object.entries(end.packages)) {
        if (pl.opacity === 0) continue
        expect(close(pl.pos, next.packages[id].pos), `${happyFlow.steps[i].id} ${id}`).toBe(true)
      }
    }
  })
})

describe('absence de doublons visuels', () => {
  it.each(SCENARIOS.map((s) => [s.id, s] as const))('%s : jamais deux objets au même endroit', (_id, s) => {
    const t = buildTimeline(s)
    t.frames.forEach((frame, i) => {
      const p = computePlacements(frameBefore(t, i), frame, 1)
      const seen = new Map<string, string>()
      for (const [id, pl] of Object.entries(p.packages)) {
        if (pl.opacity === 0) continue
        const key = pl.pos.map((v) => v.toFixed(2)).join('|')
        expect(seen.get(key), `${s.steps[i].id} : ${id} superposé à ${seen.get(key)}`).toBeUndefined()
        seen.set(key, id)
      }
    })
  })
})

describe('performance du calcul d’image', () => {
  it('calcule les placements d’une image en moins d’une milliseconde en moyenne', () => {
    const t = buildTimeline(happyFlow)
    const runs = 2000
    const start = performance.now()
    for (let i = 0; i < runs; i++) {
      const step = i % t.frames.length
      computePlacements(frameBefore(t, step), t.frames[step], (i % 100) / 100)
    }
    const avg = (performance.now() - start) / runs
    expect(avg).toBeLessThan(1)
  })
})
