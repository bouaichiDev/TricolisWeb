/**
 * « Phase » d'un colis : statut de lecture de la simulation, qui résume la
 * situation physique et logistique. Elle ne remplace pas les statuts réels,
 * affichés à côté dans l'inspecteur (`order_service_packages.status`, ligne
 * de réception…), mais elle permet de vérifier la cohérence de chaque étape :
 * transitions autorisées et type de localisation attendu.
 */
import type { Loc } from './types'

export type Phase =
  | 'announced' | 'picked_up' | 'in_transit' | 'received' | 'checked' | 'palletized'
  | 'stored' | 'prepared' | 'loaded' | 'out_for_delivery' | 'delivered' | 'handed'
  | 'unknown_code' | 'provisional' | 'damaged' | 'missing' | 'refused' | 'not_delivered'
  | 'unloaded' | 'returned' | 'transfer_prepared' | 'transfer_loaded' | 'transfer_shipped'

export type Tone = 'neutral' | 'info' | 'progress' | 'success' | 'warning' | 'danger' | 'stock'

interface PhaseDef {
  label: string
  tone: Tone
  locs: Array<Loc['kind']>
  next: Phase[]
}

const P = (label: string, tone: Tone, locs: Array<Loc['kind']>, next: Phase[]): PhaseDef => ({ label, tone, locs, next })

export const PHASES: Record<Phase, PhaseDef> = {
  announced: P('Annoncé chez le donneur d’ordre', 'neutral', ['place', 'none'], ['picked_up', 'missing', 'in_transit']),
  picked_up: P('Enlevé — à bord', 'info', ['vehicle'], ['in_transit', 'received']),
  in_transit: P('En transit vers le dépôt', 'info', ['vehicle'], ['received', 'missing', 'unknown_code', 'damaged']),
  received: P('Reçu au dépôt', 'progress', ['place'], ['checked', 'damaged', 'palletized', 'stored']),
  checked: P('Contrôlé — intact', 'progress', ['place'], ['palletized', 'stored', 'damaged']),
  palletized: P('Sur palette', 'stock', ['pallet'], ['stored']),
  stored: P('En stock (emplacement)', 'stock', ['pallet', 'rack'], ['prepared', 'transfer_prepared', 'handed', 'missing', 'stored']),
  prepared: P('Préparé pour la tournée', 'progress', ['place'], ['loaded', 'stored', 'handed']),
  loaded: P('Chargé — départ non effectué', 'info', ['vehicle'], ['out_for_delivery', 'prepared']),
  out_for_delivery: P('En livraison — départ effectué', 'info', ['vehicle', 'place'],['delivered', 'refused', 'not_delivered']),
  delivered: P('Livré', 'success', ['place', 'none'], []),
  handed: P('Remis au client au dépôt', 'success', ['place', 'none'], []),
  unknown_code: P('Code-barres inconnu', 'warning', ['place'], ['received', 'checked', 'provisional']),
  provisional: P('Colis provisoire en attente', 'warning', ['place'], ['provisional', 'received', 'checked', 'stored']),
  damaged: P('Endommagé — isolé', 'danger', ['place', 'rack'], ['checked', 'stored', 'damaged', 'returned']),
  missing: P('Manquant — non présent physiquement', 'danger', ['none'], ['received', 'stored', 'missing']),
  refused: P('Refusé par le destinataire', 'danger', ['vehicle'], ['unloaded']),
  not_delivered: P('Non livré — reste à bord', 'warning', ['vehicle'], ['unloaded', 'out_for_delivery', 'delivered']),
  unloaded: P('Déchargé au retour — à confirmer', 'warning', ['place'], ['returned']),
  returned: P('Retour confirmé au dépôt', 'stock', ['place', 'rack', 'pallet'], ['returned', 'prepared']),
  transfer_prepared: P('Préparé pour transfert', 'progress', ['place'], ['transfer_loaded']),
  transfer_loaded: P('Chargé pour transfert', 'info', ['vehicle'], ['transfer_shipped']),
  transfer_shipped: P('Transfert expédié — en route', 'info', ['vehicle'], ['received']),
}

/** Couleurs (sRGB) partagées par la scène 3D et l'interface. */
export const TONE_COLORS: Record<Tone, string> = {
  neutral: '#c8a477',
  info: '#3b82f6',
  progress: '#8b5cf6',
  success: '#16a34a',
  warning: '#f59e0b',
  danger: '#dc2626',
  stock: '#64748b',
}

export const phaseLabel = (p: Phase) => PHASES[p].label
export const phaseTone = (p: Phase) => PHASES[p].tone

export const LINE_STATUS_LABELS: Record<string, string> = {
  pending: 'En attente',
  prepared: 'Préparé',
  loaded: 'Chargé',
  delivered: 'Livré',
  missing: 'Manquant',
  damaged: 'Endommagé',
  refused: 'Refusé',
  not_delivered: 'Non livré',
  unloaded: 'Déchargé (retour)',
  returned: 'Retourné',
}
