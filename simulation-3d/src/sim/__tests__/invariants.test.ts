import { describe, expect, it } from 'vitest'
import { at } from '../engine/ops'
import { checkTransition, checkWorld } from '../engine/invariants'
import { addPackage, addPallet, emptyWorld, addVehicle } from '../engine/world'

const world = () => {
  const w = emptyWorld('—')
  addVehicle(w, 'VH-01', 'parking-1')
  return w
}

describe('invariants : ils détectent bien les incohérences', () => {
  it('deux colis dans la même case', () => {
    const w = world()
    addPackage(w, 'PKG-001', at.place('depotA-control', 0), { phase: 'checked' })
    addPackage(w, 'PKG-002', at.place('depotA-control', 0), { phase: 'checked' })
    expect(checkWorld(w).join()).toMatch(/même case/)
  })

  it('un statut incompatible avec la localisation', () => {
    const w = world()
    addPackage(w, 'PKG-001', at.place('depotA-prep', 0), { phase: 'loaded' })
    expect(checkWorld(w).join()).toMatch(/incompatible/)
  })

  it('un colis manquant affiché comme présent', () => {
    const w = world()
    addPackage(w, 'PKG-001', at.place('depotA-reception', 0), { phase: 'missing' })
    expect(checkWorld(w)).not.toEqual([])
  })

  it('un fantôme physiquement présent', () => {
    const w = world()
    addPackage(w, 'PKG-001', at.place('depotA-reception', 0), { phase: 'received', ghost: at.place('depotA-reception', 1) })
    expect(checkWorld(w).join()).toMatch(/fantôme/)
  })

  it('deux palettes dans le même emplacement', () => {
    const w = world()
    addPallet(w, 'P1', 'PAL-A', at.rack('A-01'))
    addPallet(w, 'P2', 'PAL-B', at.rack('A-01'))
    expect(checkWorld(w).join()).toMatch(/même emplacement/)
  })

  it('un colis sur une palette démontée', () => {
    const w = world()
    addPallet(w, 'P1', 'PAL-A', at.rack('A-01'))
    w.pallets.P1.status = 'dismantled'
    addPackage(w, 'PKG-001', at.pallet('P1', 0), { phase: 'stored' })
    expect(checkWorld(w).join()).toMatch(/démontée/)
  })

  it('une référence de lieu inconnue', () => {
    const w = world()
    addPackage(w, 'PKG-001', at.rack('Z-99'), { phase: 'stored' })
    expect(checkWorld(w).join()).toMatch(/inconnu/)
  })

  it('une transition interdite (livré → chargé)', () => {
    const a = world()
    addPackage(a, 'PKG-001', at.place('customer-door', 0), { phase: 'delivered' })
    const b = structuredClone(a)
    b.packages['PKG-001'].phase = 'loaded'
    b.packages['PKG-001'].loc = at.vehicle('VH-01', 0)
    expect(checkTransition(a, b).join()).toMatch(/transition interdite/)
  })

  it('un colis qui disparaît de l’état', () => {
    const a = world()
    addPackage(a, 'PKG-001', at.place('depotA-control', 0), { phase: 'checked' })
    const b = structuredClone(a)
    delete b.packages['PKG-001']
    expect(checkTransition(a, b)).not.toEqual([])
  })

  it('un état cohérent ne lève aucune erreur', () => {
    const w = world()
    addPallet(w, 'P1', 'PAL-A', at.rack('A-01'))
    addPackage(w, 'PKG-001', at.pallet('P1', 0), { phase: 'stored' })
    addPackage(w, 'PKG-002', at.vehicle('VH-01', 0), { phase: 'loaded' })
    expect(checkWorld(w)).toEqual([])
  })
})
