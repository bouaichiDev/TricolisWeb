import { describe, expect, it } from 'vitest'
import { along, carryPath } from '../engine/carryPath'
import { computePlacements } from '../engine/positions'
import { buildTimeline, frameBefore } from '../engine/timeline'
import { RACK_LOCATIONS } from '../layout/places'
import { REAR_LENGTH } from '../layout/vehiclePath'
import { happyFlow } from '../scenarios/happy'

const stepIndex = (id: string) => happyFlow.steps.findIndex((s) => s.id === id)

describe('trajectoires de manutention', () => {
  it('interpole le long de la polyligne, extrémités comprises', () => {
    const path = carryPath([0, 0, 0], [[0, 1, 0]], [4, 0, 0], [[4, 1, 0]])
    expect(path).toEqual([[0, 0, 0], [0, 1, 0], [4, 1, 0], [4, 0, 0]])
    expect(along(path, 0).pos).toEqual([0, 0, 0])
    expect(along(path, 1).pos).toEqual([4, 0, 0])
    expect(along(path, 0.5).pos).toEqual([2, 1, 0])
  })

  it('un colis déchargé sort par l’arrière du camion, jamais à travers la caisse', () => {
    const t = buildTimeline(happyFlow)
    const i = stepIndex('reception-scan')
    const before = frameBefore(t, i)
    const truck = computePlacements(before, t.frames[i], 0).vehicles['VH-01']
    // Le camion est à quai, l'arrière vers le nord (-Z) : sa porte est à z ≈ truck.z - REAR.
    const rearZ = truck.z - REAR_LENGTH.truck
    let sawRear = false
    for (let k = 0; k <= 1; k += 0.02) {
      const p = computePlacements(before, t.frames[i], k).packages['PKG-001'].pos
      if (Math.abs(p[2] - rearZ) < 1.2 && Math.abs(p[0] - truck.x) < 0.6) sawRear = true
      // Tant que le colis est le long de la caisse, il reste dans son gabarit.
      if (p[2] > rearZ + 0.2) expect(Math.abs(p[0] - truck.x)).toBeLessThan(1.15)
    }
    expect(sawRear).toBe(true)
  })

  it('une palette rejoint son emplacement par l’allée, face au rayonnage', () => {
    const t = buildTimeline(happyFlow)
    const i = stepIndex('putaway')
    const a01 = RACK_LOCATIONS['A-01'].position
    const mid = computePlacements(frameBefore(t, i), t.frames[i], 0.85).pallets['PAL-1']
    expect(mid.moving).toBe(true)
    expect(mid.pos[2]).toBeGreaterThan(a01[2])
    expect(mid.travel).not.toBeNull()
  })
})
