/**
 * Libellés lisibles des localisations et des documents.
 */
import { PLACES, RACK_LOCATIONS } from '../layout/places'
import { ROAD_NODES } from '../layout/roads'
import { VEHICLES } from '../data/parties'
import type { Loc, RecordType, World } from '../model/types'

export function describeLoc(w: World, loc: Loc, depth = 0): string {
  switch (loc.kind) {
    case 'none':
      return 'Hors site (non présent physiquement)'
    case 'place': {
      const p = PLACES[loc.place]
      return p ? `${p.site} · ${p.label}` : loc.place
    }
    case 'rack': {
      const r = RACK_LOCATIONS[loc.code]
      return r ? `${r.site} · Emplacement ${loc.code}` : `Emplacement ${loc.code}`
    }
    case 'vehicle': {
      const v = VEHICLES[loc.vehicle]
      const node = w.vehicles[loc.vehicle]?.node
      return `À bord ${loc.vehicle} (${v?.label ?? '?'}) · ${node ? ROAD_NODES[node]?.label : ''}`
    }
    case 'pallet': {
      const pal = w.pallets[loc.pallet]
      if (!pal) return `Palette ${loc.pallet}`
      if (depth > 2) return `Palette ${pal.reference}`
      return `Palette ${pal.reference} → ${describeLoc(w, pal.loc, depth + 1)}`
    }
  }
}

/** Code d'emplacement de stockage d'un colis (direct ou via sa palette). */
export function storageCode(w: World, loc: Loc): string | null {
  if (loc.kind === 'rack') return loc.code
  if (loc.kind === 'pallet') {
    const pal = w.pallets[loc.pallet]
    return pal?.loc.kind === 'rack' ? pal.loc.code : null
  }
  return null
}

export const RECORD_TYPE_LABELS: Record<RecordType, string> = {
  order: 'Commande',
  service: 'Service de commande',
  tour: 'Tournée',
  stop: 'Arrêt de tournée',
  reception: 'Réception',
  transfer: 'Transfert inter-dépôts',
  pickup: 'Retrait au dépôt',
  inventory: 'Inventaire',
  anomaly: 'Anomalie colis',
  claim: 'Réclamation',
  collection: 'Encaissement',
  pod: 'Preuve de livraison',
  exception: 'Exception de réception',
  execution: 'Exécution de prestation',
}
