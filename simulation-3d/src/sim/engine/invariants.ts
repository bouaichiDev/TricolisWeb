/**
 * Règles de cohérence vérifiées sur chaque état d'un scénario (tests).
 *
 * - un colis n'occupe qu'une case, et aucune case n'est occupée deux fois ;
 * - la localisation est compatible avec le statut (un colis « chargé » est
 *   dans un véhicule, un colis « manquant » n'est nulle part…) ;
 * - les transitions de statut d'une étape à l'autre sont autorisées ;
 * - toute référence (lieu, emplacement, véhicule, palette, document) existe.
 */
import { PLACES, RACK_LOCATIONS } from '../layout/places'
import { PHASES } from '../model/phases'
import type { Loc, World } from '../model/types'

function locKey(loc: Loc): string | null {
  switch (loc.kind) {
    case 'none': return null
    case 'place': return `place:${loc.place}:${loc.slot}`
    case 'vehicle': return `vehicle:${loc.vehicle}:${loc.slot}`
    case 'pallet': return `pallet:${loc.pallet}:${loc.slot}`
    case 'rack': return `rack:${loc.code}:${loc.slot}`
  }
}

function refError(w: World, loc: Loc, who: string): string | null {
  if (loc.kind === 'place' && !PLACES[loc.place]) return `${who} : lieu inconnu ${loc.place}`
  if (loc.kind === 'rack' && !RACK_LOCATIONS[loc.code]) return `${who} : emplacement inconnu ${loc.code}`
  if (loc.kind === 'vehicle' && !w.vehicles[loc.vehicle]) return `${who} : véhicule inconnu ${loc.vehicle}`
  if (loc.kind === 'pallet') {
    const pal = w.pallets[loc.pallet]
    if (!pal) return `${who} : palette inconnue ${loc.pallet}`
    if (pal.status !== 'active') return `${who} : sur une palette démontée`
    if (pal.loc.kind === 'none') return `${who} : sur une palette hors site`
  }
  return null
}

export function checkWorld(w: World): string[] {
  const errors: string[] = []
  const used = new Map<string, string>()
  const occupy = (loc: Loc, who: string) => {
    const key = locKey(loc)
    if (!key) return
    if (used.has(key)) errors.push(`${who} et ${used.get(key)} occupent la même case (${key})`)
    used.set(key, who)
  }
  for (const p of Object.values(w.packages)) {
    const def = PHASES[p.phase]
    if (!def) { errors.push(`${p.reference} : statut inconnu ${p.phase}`); continue }
    // Un fantôme porte la croyance du système (colis « en stock » introuvable) :
    // le colis lui-même n'est alors nulle part physiquement.
    if (p.ghost) {
      if (p.loc.kind !== 'none') errors.push(`${p.reference} : fantôme alors qu'il est physiquement présent`)
    } else if (!def.locs.includes(p.loc.kind)) {
      errors.push(`${p.reference} : « ${def.label} » incompatible avec une localisation ${p.loc.kind}`)
    }
    if (p.reception && !w.records[p.reception.reception]) errors.push(`${p.reference} : réception ${p.reception.reception} absente`)
    if (p.reception?.presence === 'missing' && p.loc.kind !== 'none' && p.phase === 'missing') errors.push(`${p.reference} : manquant mais présent`)
    const err = refError(w, p.loc, p.reference)
    if (err) errors.push(err)
    occupy(p.loc, p.reference)
  }
  const rackUse = new Map<string, string>()
  for (const pal of Object.values(w.pallets)) {
    if (pal.loc.kind === 'pallet') errors.push(`${pal.reference} : une palette ne se pose pas sur une palette`)
    const err = refError(w, pal.loc, pal.reference)
    if (err) errors.push(err)
    if (pal.loc.kind === 'rack') {
      if (rackUse.has(pal.loc.code)) errors.push(`${pal.reference} et ${rackUse.get(pal.loc.code)} dans le même emplacement`)
      rackUse.set(pal.loc.code, pal.reference)
    } else occupy(pal.loc, pal.reference)
  }
  for (const p of Object.values(w.packages)) {
    if (p.loc.kind === 'rack' && rackUse.has(p.loc.code)) errors.push(`${p.reference} posé dans ${p.loc.code} occupé par une palette`)
  }
  const nodes = new Map<string, string>()
  for (const v of Object.values(w.vehicles)) {
    if (nodes.has(v.node) && !v.node.startsWith('j-')) errors.push(`${v.id} et ${nodes.get(v.node)} au même quai ${v.node}`)
    nodes.set(v.node, v.id)
  }
  return errors
}

/** Transitions de statut entre deux états successifs. */
export function checkTransition(before: World, after: World): string[] {
  const errors: string[] = []
  for (const p of Object.values(after.packages)) {
    const b = before.packages[p.id]
    if (!b) continue
    if (!after.packages[p.id]) errors.push(`${b.reference} a disparu de l'état`)
    if (b.phase !== p.phase && !PHASES[b.phase].next.includes(p.phase)) {
      errors.push(`${p.reference} : transition interdite ${b.phase} → ${p.phase}`)
    }
  }
  for (const id of Object.keys(before.packages)) {
    if (!after.packages[id]) errors.push(`${id} a disparu de l'état (il doit rester suivi)`)
  }
  return errors
}
