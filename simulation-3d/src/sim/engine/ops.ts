/**
 * Opérations élémentaires d'un scénario. Chacune est une fonction pure
 * appliquée à une copie de l'état : rejouer les étapes 0..n reconstruit
 * toujours exactement le même monde, ce qui rend le retour arrière fiable.
 */
import type { Phase } from '../model/phases'
import type { Callout, LineStatus, Loc, Op, PackageState, RecordState, SimEvent, World } from '../model/types'

export const at = {
  none: (): Loc => ({ kind: 'none' }),
  place: (place: string, slot = 0): Loc => ({ kind: 'place', place, slot }),
  vehicle: (vehicle: string, slot = 0): Loc => ({ kind: 'vehicle', vehicle, slot }),
  pallet: (pallet: string, slot = 0): Loc => ({ kind: 'pallet', pallet, slot }),
  rack: (code: string, slot = 0): Loc => ({ kind: 'rack', code, slot }),
}

const list = (ids: string | string[]) => (Array.isArray(ids) ? ids : [ids])

function pkg(w: World, id: string): PackageState {
  const p = w.packages[id]
  if (!p) throw new Error(`Colis absent du scénario : ${id}`)
  return p
}

/** Déplace un colis (une seule localisation à la fois, par construction). */
export const move = (id: string, loc: Loc): Op => (w) => { pkg(w, id).loc = loc }

/** Déplace plusieurs colis dans des cases consécutives d'un même contenant. */
export const moveAll = (ids: string[], make: (slot: number) => Loc, first = 0): Op => (w) => {
  ids.forEach((id, i) => { pkg(w, id).loc = make(first + i) })
}

export const movePallet = (id: string, loc: Loc): Op => (w) => {
  const p = w.pallets[id]
  if (!p) throw new Error(`Palette absente du scénario : ${id}`)
  p.loc = loc
}

export const phase = (ids: string | string[], value: Phase, line?: LineStatus | null): Op => (w) => {
  for (const id of list(ids)) {
    const p = pkg(w, id)
    p.phase = value
    if (line !== undefined) p.line = line
  }
}

export const patchPackage = (ids: string | string[], patch: Partial<PackageState>): Op => (w) => {
  for (const id of list(ids)) Object.assign(pkg(w, id), patch)
}

export const reception = (ids: string | string[], patch: Partial<NonNullable<PackageState['reception']>> & { reception?: string }): Op => (w) => {
  for (const id of list(ids)) {
    const p = pkg(w, id)
    p.reception = { reception: '', presence: 'expected', condition: 'unknown', status: 'pending', ...p.reception, ...patch }
  }
}

export const drive = (vehicle: string, node: string): Op => (w) => { w.vehicles[vehicle].node = node }
export const cargo = (vehicle: string, open: boolean): Op => (w) => { w.vehicles[vehicle].cargoOpen = open }
export const door = (id: string, open: boolean): Op => (w) => { w.doors[id] = open }
export const actor = (id: string, spot: string): Op => (w) => { w.actors[id] = { id, spot } }

export const record = (r: RecordState): Op => (w) => { w.records[r.id] = structuredClone(r) }

export const status = (id: string, value: string, fields?: Record<string, string>): Op => (w) => {
  const r = w.records[id]
  if (!r) throw new Error(`Document absent du scénario : ${id}`)
  r.status = value
  if (fields) r.fields = { ...r.fields, ...fields }
}

export const track = (entities: string | string[], code: string, label: string, tone: SimEvent['tone'] = 'info'): Op =>
  (w, step) => { w.events.push({ step, clock: w.clock, code, label, entities: list(entities), tone }) }

export const scan = (ids: string | string[]): Op => (w) => { w.scans.push(...list(ids)) }
export const highlight = (ids: string | string[]): Op => (w) => { w.highlights.push(...list(ids)) }

export const callout = (anchor: string, text: string, tone: Callout['tone'] = 'info'): Op => (w) => {
  w.callouts.push({ id: `${anchor}:${w.callouts.length}`, anchor, text, tone })
}

/** Ajoute un colis en cours de scénario (colis provisoire, par exemple). */
export const spawn = (p: PackageState): Op => (w) => { w.packages[p.id] = structuredClone(p) }

export const addPalletOp = (id: string, reference: string, loc: Loc, depot = 'DEP-LYS'): Op => (w) => {
  w.pallets[id] = { id, reference, status: 'active', depot, loc }
}

export const clearPhysical = (id: string): Op => move(id, at.none())
