/**
 * Changements entre deux états : alimente la liste « Ce qui change » de
 * chaque étape (évolution des statuts, des localisations, des documents).
 */
import { LINE_STATUS_LABELS, phaseLabel, phaseTone, type Tone } from '../model/phases'
import type { World } from '../model/types'
import { describeLoc } from './describe'

export interface Change {
  entity: string
  reference: string
  field: string
  from: string
  to: string
  tone: Tone
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function diffWorlds(before: World, after: World): Change[] {
  const out: Change[] = []
  for (const p of Object.values(after.packages)) {
    const b = before.packages[p.id]
    if (!b) {
      out.push({ entity: p.id, reference: p.reference, field: 'Création', from: '—', to: phaseLabel(p.phase), tone: phaseTone(p.phase) })
      continue
    }
    if (b.phase !== p.phase) out.push({ entity: p.id, reference: p.reference, field: 'Statut', from: phaseLabel(b.phase), to: phaseLabel(p.phase), tone: phaseTone(p.phase) })
    if (b.line !== p.line && p.line) {
      out.push({ entity: p.id, reference: p.reference, field: 'Ligne de service', from: b.line ? LINE_STATUS_LABELS[b.line] : '—', to: LINE_STATUS_LABELS[p.line], tone: 'info' })
    }
    if (p.reception && !same(b.reception, p.reception)) {
      const r = p.reception
      out.push({ entity: p.id, reference: p.reference, field: 'Réception', from: b.reception ? `${b.reception.presence} · ${b.reception.condition}` : '—', to: `${r.presence} · ${r.condition}`, tone: r.condition === 'damaged' || r.presence === 'missing' ? 'danger' : 'progress' })
    }
    if (!same(b.loc, p.loc)) out.push({ entity: p.id, reference: p.reference, field: 'Localisation', from: describeLoc(before, b.loc), to: describeLoc(after, p.loc), tone: 'neutral' })
    if (b.reference !== p.reference) out.push({ entity: p.id, reference: p.reference, field: 'Référence', from: b.reference, to: p.reference, tone: 'info' })
  }
  for (const pal of Object.values(after.pallets)) {
    const b = before.pallets[pal.id]
    if (!b) out.push({ entity: pal.id, reference: pal.reference, field: 'Création', from: '—', to: 'Palette active', tone: 'stock' })
    else if (!same(b.loc, pal.loc)) out.push({ entity: pal.id, reference: pal.reference, field: 'Localisation', from: describeLoc(before, b.loc), to: describeLoc(after, pal.loc), tone: 'stock' })
  }
  for (const r of Object.values(after.records)) {
    const b = before.records[r.id]
    if (!b) out.push({ entity: r.id, reference: r.reference, field: 'Document créé', from: '—', to: r.status, tone: 'info' })
    else if (b.status !== r.status) out.push({ entity: r.id, reference: r.reference, field: 'Statut', from: b.status, to: r.status, tone: 'info' })
  }
  return out
}
