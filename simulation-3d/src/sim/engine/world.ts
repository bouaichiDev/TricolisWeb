/**
 * Construction de l'état initial d'un scénario à partir du jeu fictif.
 */
import { CUSTOMERS, RECIPIENTS } from '../data/parties'
import { ORDERS, PACKAGE_DEFS } from '../data/orders'
import type { Phase } from '../model/phases'
import type { LineStatus, Loc, PackageState, RecordState, World } from '../model/types'

export function emptyWorld(clock: string): World {
  return {
    clock, packages: {}, pallets: {}, vehicles: {}, actors: {}, doors: {},
    records: {}, events: [], highlights: [], scans: [], callouts: [],
  }
}

export interface PackageInit {
  phase: Phase
  line?: LineStatus | null
  label?: PackageState['label']
  ghost?: Loc | null
}

export function makePackage(id: string, loc: Loc, init: PackageInit): PackageState {
  const def = PACKAGE_DEFS[id]
  if (!def) throw new Error(`Colis de démonstration inconnu : ${id}`)
  return {
    id, reference: def.reference, barcode: def.barcode, orderId: def.order, provisional: false,
    size: def.size, loc, phase: init.phase, line: init.line === undefined ? 'pending' : init.line, reception: null,
    aliases: [], label: init.label ?? 'tricolis', damaged: false, ghost: init.ghost ?? null,
  }
}

export function addPackage(w: World, id: string, loc: Loc, init: PackageInit): PackageState {
  const p = makePackage(id, loc, init)
  w.packages[id] = p
  return p
}

export function addPallet(w: World, id: string, reference: string, loc: Loc, depot = 'DEP-LYS') {
  w.pallets[id] = { id, reference, status: 'active', depot, loc }
}

export function addVehicle(w: World, id: string, node: string) {
  w.vehicles[id] = { id, node, cargoOpen: false }
}

export function addActors(w: World, spots: Record<string, string>) {
  for (const [id, spot] of Object.entries(spots)) w.actors[id] = { id, spot }
}

export function addRecord(w: World, r: RecordState) {
  w.records[r.id] = r
}

/** Commande + un document par service, avec les statuts `OrderStatus` / `OrderServiceStatus`. */
export function addOrder(w: World, orderId: string, status: string, serviceStatus: string | string[]) {
  const o = ORDERS[orderId]
  const c = CUSTOMERS[o.customer]
  const r = RECIPIENTS[o.recipient]
  addRecord(w, {
    id: o.id, type: 'order', reference: o.number, status,
    fields: {
      'Donneur d’ordre': `${c.name} (${c.code})`,
      'Référence client': o.externalRef,
      'Adresse de chargement': c.address,
      'Destinataire': r.name,
      'Adresse de livraison': r.address,
      'Contacts': `Chargement : ${c.contact} · Livraison : ${r.phone}`,
      'Articles': o.articles.join(' · '),
      'Transport': o.transport,
      'Colis': o.packages.map((p) => PACKAGE_DEFS[p].reference).join(', '),
    },
  })
  o.services.forEach((s, i) => addRecord(w, {
    id: s.number, type: 'service', reference: s.number,
    status: Array.isArray(serviceStatus) ? serviceStatus[i] : serviceStatus,
    fields: { Service: `${s.code} — ${s.label}`, Adresse: s.address, Créneau: s.window, Commande: o.number },
  }))
}

/** Services d'une commande, pour l'inspecteur d'un colis. */
export function servicesOf(orderId: string | null) {
  return orderId ? ORDERS[orderId]?.services ?? [] : []
}

/** Carton physique sans fiche Tricolis (colis non déclaré). */
export function makeLoosePackage(id: string, reference: string, loc: Loc, phase: Phase, size: PackageState['size'] = 'M'): PackageState {
  return {
    id, reference, barcode: '—', orderId: null, provisional: false, size, loc, phase, line: null,
    reception: null, aliases: [], label: 'none', damaged: false, ghost: null,
  }
}

/** Historique antérieur au scénario (étape -1), pour les parcours aller-retour. */
export function addHistory(w: World, entities: string[], items: Array<[clock: string, code: string, label: string]>) {
  for (const [clock, code, label] of items) w.events.push({ step: -1, clock, code, label, entities, tone: 'info' })
}
