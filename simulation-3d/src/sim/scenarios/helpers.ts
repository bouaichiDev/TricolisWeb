/**
 * Aides de rédaction des scénarios : étapes, documents métier, état de base.
 */
import { ACTORS, VEHICLES } from '../data/parties'
import { ORDERS } from '../data/orders'
import { addActors, addOrder, addVehicle, emptyWorld } from '../engine/world'
import type { CameraPreset, Op, RecordState, Step, StepPanel, World } from '../model/types'

export function step(
  id: string, title: string, actor: string, clock: string, camera: CameraPreset,
  summary: string, ops: Op[], extra: { panel?: StepPanel; duration?: number; crew?: Step['crew'] } = {},
): Step {
  return { id, title, actor, clock, camera, summary, ops, ...extra }
}

export const orderOp = (orderId: string, status: string, services: string | string[]): Op => (w) => addOrder(w, orderId, status, services)

/** Monde de départ commun : deux véhicules au parking, chauffeurs en cabine. */
export function baseWorld(clock: string, actors: Record<string, string> = {}): World {
  const w = emptyWorld(clock)
  addVehicle(w, 'VH-01', 'parking-1')
  addVehicle(w, 'VH-02', 'parking-2')
  for (const d of ['shipper-dock', 'depotA-in', 'depotA-out', 'depotB-in']) w.doors[d] = false
  addActors(w, { 'drv-karim': 'vehicle:VH-01', 'drv-sophie': 'vehicle:VH-02', 'clk-lucas': 'depotA-reception', ...actors })
  return w
}

export function tourRecord(id: string, number: string, status: string, vehicle: string, driver: string, date: string, stops: string): RecordState {
  const v = VEHICLES[vehicle]
  return {
    id, type: 'tour', reference: `Tournée n° ${number}`, status,
    fields: {
      Date: date, Dépôt: 'DEP-LYS — Dépôt Lyon-Est', Véhicule: `${vehicle} · ${v.label} · ${v.plate}`,
      Chauffeur: ACTORS[driver].name, Arrêts: stops,
    },
  }
}

export function stopRecord(id: string, label: string, status: string, services: string): RecordState {
  return { id, type: 'stop', reference: label, status, fields: { 'Services rattachés': services } }
}

export function receptionRecord(id: string, external: string, status: string, customer: string, depot: string, expected: string): RecordState {
  return {
    id, type: 'reception', reference: `Réception ${external}`, status,
    fields: { 'N° externe': external, Client: customer, Dépôt: depot, 'Attendue le': expected, Origine: 'Import de l’avis d’expédition (jamais créée par un scan)' },
  }
}

export function genericRecord(id: string, type: RecordState['type'], reference: string, status: string, fields: Record<string, string>): RecordState {
  return { id, type, reference, status, fields }
}

/** Libellés des services d'une commande, pour un arrêt de tournée. */
export function serviceList(orderId: string, codes: string[]) {
  return ORDERS[orderId].services.filter((s) => codes.includes(s.code)).map((s) => `${s.number} (${s.label})`).join(', ')
}
