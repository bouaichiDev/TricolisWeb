/**
 * Choix des étiquettes affichées dans la scène : objets sélectionnés,
 * survolés, mis en évidence ou scannés, fantômes, personnages et bulles.
 */
import { useMemo } from 'react'
import { ACTORS } from '@/sim/data/parties'
import { PHASES, TONE_COLORS } from '@/sim/model/phases'
import type { LabelSpec } from '@/scene/labels/registry'
import type { Simulation } from './useSimulation'

export function useLabelSpecs(sim: Simulation, hoveredId: string | null): LabelSpec[] {
  const { before, after, selectedId } = sim
  return useMemo(() => {
    const specs: LabelSpec[] = []
    const flagged = new Set([...after.highlights, ...after.scans])
    const tagClass = (id: string, base: string) => `${base}${selectedId === id ? ' sim-tag--selected' : ''}`
    const wanted = (id: string) => id === selectedId || id === hoveredId || flagged.has(id)

    const ids = new Set([...Object.keys(before.packages), ...Object.keys(after.packages)])
    for (const id of ids) {
      const p = after.packages[id] ?? before.packages[id]
      if (wanted(id)) specs.push({ key: `p:${id}`, kind: 'package', target: id, text: p.reference, className: tagClass(id, 'sim-tag'), color: TONE_COLORS[PHASES[p.phase].tone] })
      if (p.ghost && p.loc.kind === 'none') specs.push({ key: `g:${id}`, kind: 'ghost', target: id, text: `${p.reference} · absent`, className: 'sim-tag sim-tag--ghost' })
    }
    for (const id of Object.keys({ ...before.pallets, ...after.pallets })) {
      const pal = after.pallets[id] ?? before.pallets[id]
      if (wanted(id)) specs.push({ key: `pl:${id}`, kind: 'pallet', target: id, text: pal.reference, className: tagClass(id, 'sim-tag sim-tag--pallet') })
    }
    for (const id of Object.keys(after.vehicles)) {
      if (wanted(id)) specs.push({ key: `v:${id}`, kind: 'vehicle', target: id, text: id, className: tagClass(id, 'sim-tag sim-tag--vehicle') })
    }
    for (const id of Object.keys(ACTORS)) {
      if (before.actors[id] || after.actors[id]) {
        specs.push({ key: `a:${id}`, kind: 'actor', target: id, text: ACTORS[id].name.split(' ')[0], className: 'sim-actor-tag', color: ACTORS[id].color })
      }
    }
    for (const c of after.callouts) {
      specs.push({ key: `c:${c.id}`, kind: 'callout', target: c.anchor, text: c.text, className: `sim-callout sim-callout--${c.tone}` })
    }
    return specs
  }, [before, after, selectedId, hoveredId])
}
