/**
 * Socle des scénarios de réception (A à D) : le porteur VH-01 arrive au
 * dépôt Lyon-Est avec la commande MLU-2026-000150, dont l'avis d'expédition
 * a créé une réception attendue de 3 colis.
 */
import { ROLES } from '../data/parties'
import { actor, at, cargo, door, drive, status, track } from '../engine/ops'
import { addOrder, addPackage, addRecord } from '../engine/world'
import type { Op, World } from '../model/types'
import { baseWorld, receptionRecord, step, tourRecord } from './helpers'

export const INBOUND_ORDER = 'MLU-2026-000150'
export const INBOUND_PKGS = ['PKG-030', 'PKG-031', 'PKG-032']

/** `onBoard` : colis réellement chargés ; les autres restent attendus mais absents. */
export function inboundWorld(onBoard: string[] = INBOUND_PKGS, extra?: (w: World) => void): World {
  const w = baseWorld('17/11 · 09:30', { 'pln-ines': 'planning-office', 'shp-paul': 'shipper-office' })
  w.vehicles['VH-01'].node = 'j-shipper'
  addOrder(w, INBOUND_ORDER, 'in_progress', ['completed', 'planned'])
  addRecord(w, tourRecord('T1042', '1042', 'in_progress', 'VH-01', 'drv-karim', '17/11/2026', '1 arrêt — Maison Lumière (enlèvement)'))
  addRecord(w, receptionRecord('REC-0150', 'ML-ASN-0150', 'expected', 'Maison Lumière', 'DEP-LYS — Lyon-Est', '17/11'))
  let slot = 0
  for (const id of INBOUND_PKGS) {
    const onTruck = onBoard.includes(id)
    const p = addPackage(w, id, onTruck ? at.vehicle('VH-01', slot++) : at.none(), { phase: onTruck ? 'in_transit' : 'announced' })
    p.reception = { reception: 'REC-0150', presence: 'expected', condition: 'unknown', status: 'pending' }
  }
  extra?.(w)
  return w
}

export function arrivalStep(summary: string, more: Op[] = []) {
  return step('arrival', 'Arrivée au quai de réception', ROLES.clerk, '17/11 · 09:52', 'depotA-docks', summary, [
    drive('VH-01', 'depotA-in'),
    door('depotA-in', true),
    cargo('VH-01', true),
    actor('drv-karim', 'depotA-reception'),
    actor('clk-lucas', 'depotA-control'),
    status('REC-0150', 'in_progress'),
    track(INBOUND_ORDER, 'reception.started', 'Réception ML-ASN-0150 ouverte'),
    ...more,
  ])
}
