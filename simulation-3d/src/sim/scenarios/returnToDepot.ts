/**
 * Scénario G — Retour au dépôt : un colis refusé chez le destinataire revient
 * au dépôt, est scanné, confirmé et rangé en zone retours. Son historique
 * montre l'aller et le retour.
 */
import { ROLES } from '../data/parties'
import { actor, at, callout, cargo, drive, move, phase, record, scan, status, track } from '../engine/ops'
import { addHistory, addOrder, addPackage, addRecord } from '../engine/world'
import type { Scenario } from '../model/types'
import { baseWorld, genericRecord, serviceList, step, stopRecord, tourRecord } from './helpers'

const ORDER = 'TNV-2026-000318'
const BACK = 'PKG-020'
const KEPT = 'PKG-021'
const REASON = 'Refus : serveur non commandé par ce site'

export const returnToDepot: Scenario = {
  id: 'return',
  code: 'G',
  title: 'Retour au dépôt',
  short: 'Retour',
  description: 'Un colis refusé revient au dépôt : scan au déchargement, confirmation, rangement en zone retours et historique aller-retour.',
  focus: BACK,
  initial: () => {
    const w = baseWorld('20/11 · 10:40', { 'rcp-client': 'customer-porch' })
    w.vehicles['VH-02'].node = 'customer-curb'
    w.actors['drv-sophie'].spot = 'customer-door'
    addOrder(w, ORDER, 'in_progress', 'in_progress')
    addRecord(w, tourRecord('T1055', '1055', 'in_progress', 'VH-02', 'drv-sophie', '20/11/2026', '1 arrêt — Société Durand Optique'))
    addRecord(w, stopRecord('T1055-S1', 'Arrêt 1 — Durand Optique, Bron', 'arrived', serviceList(ORDER, ['LIV'])))
    addPackage(w, BACK, at.vehicle('VH-02', 0), { phase: 'out_for_delivery', line: 'loaded' })
    addPackage(w, KEPT, at.vehicle('VH-02', 1), { phase: 'out_for_delivery', line: 'loaded' })
    addHistory(w, [BACK, KEPT], [
      ['15/11 · 11:02', 'order.created', 'Commande créée (TechNova)'],
      ['17/11 · 10:05', 'package.received', 'Reçu au dépôt Lyon-Est'],
      ['17/11 · 10:40', 'package.stored', 'En stock — A-03'],
      ['20/11 · 06:50', 'tour.package.prepare', 'Préparé pour la tournée 1055'],
      ['20/11 · 07:35', 'tour.package.load', 'Chargé dans VH-02'],
      ['20/11 · 07:50', 'tour.depart', 'Départ en livraison'],
    ])
    return w
  },
  steps: [
    step('refusal', 'Refus à la livraison', ROLES.recipient, '20/11 · 10:45', 'customer',
      `Le destinataire accepte l’onduleur mais refuse le serveur (« ${REASON} »). La ligne du colis refusé passe « refusée » avec son motif ; le colis reste à bord.`, [
        move(KEPT, at.place('customer-door', 0)),
        phase(KEPT, 'delivered', 'delivered'),
        phase(BACK, 'refused', 'refused'),
        scan([BACK, KEPT]),
        track(KEPT, 'package.delivered', 'Livré — signé par M. Durand', 'success'),
        track(BACK, 'tour.package.refused', REASON, 'danger'),
        callout('VH-02', 'TRC-PKG-020 refusé — reste à bord', 'danger'),
      ]),

    step('drive-back', 'Retour vers le dépôt', ROLES.driver, '20/11 · 15:30', 'road-east',
      'La tournée terminée, Sophie revient au quai de réception de Lyon-Est avec le colis refusé.', [
        actor('drv-sophie', 'vehicle:VH-02'),
        actor('rcp-client', 'customer-inside'),
        move(KEPT, at.none()),
        status('T1055-S1', 'completed'),
        drive('VH-02', 'depotA-in'),
        record(genericRecord('RET-1055', 'tour', 'Retour de tournée 1055', 'draft', { Lignes: '1 colis refusé' })),
      ]),

    step('unload', 'Scan au déchargement', ROLES.driver, '20/11 · 15:45', 'depotA-docks',
      'Sophie décharge et scanne le colis : il passe « déchargé », en attente de confirmation par le dépôt. Le retour de tournée est soumis.', [
        cargo('VH-02', true),
        actor('drv-sophie', 'depotA-reception'),
        move(BACK, at.place('depotA-reception', 0)),
        phase(BACK, 'unloaded', 'unloaded'),
        status('RET-1055', 'submitted'),
        scan(BACK),
        track(BACK, 'tour.package.unload', 'Déchargé au retour', 'warning'),
      ]),

    step('confirm', 'Contrôle et confirmation', ROLES.clerk, '20/11 · 15:52', 'depotA-docks',
      'Lucas contrôle l’état du colis (« ok » ; « endommagé » ouvrirait une anomalie) et confirme le retour : la ligne passe « retournée ». La tournée est clôturée.', [
        actor('clk-lucas', 'depotA-reception'),
        phase(BACK, 'returned', 'returned'),
        status('RET-1055', 'confirmed', { État: 'ok' }),
        status('T1055', 'completed'),
        track(BACK, 'tour.return.confirmed', 'Retour confirmé au dépôt'),
      ]),

    step('store', 'Rangement en zone retours', ROLES.clerk, '20/11 · 16:05', 'racks',
      'Le colis est rangé à l’emplacement R-01, dédié aux retours, en attendant la décision du donneur d’ordre (relivraison ou reprise).', [
        actor('clk-lucas', 'depotA-returns'),
        move(BACK, at.rack('R-01')),
        scan(BACK),
        track(BACK, 'package_stored', 'Rangé en R-01 (zone retours)'),
        callout('R-01', 'Retour · TRC-PKG-020', 'warning'),
      ]),

    step('history', 'Historique aller-retour', ROLES.system, '20/11 · 16:10', 'racks',
      'L’historique du colis montre l’aller (réception, stockage, préparation, chargement, départ) puis le retour (refus, déchargement, confirmation, rangement).', [
        track(BACK, 'customer.notified', 'TechNova informé du retour', 'info'),
      ], { panel: { kind: 'discrepancy', title: 'TRC-PKG-020 — aller / retour', rows: [
        { label: 'Aller', expected: 'Lyon-Est → Bron', found: 'Départ 20/11 07:50', ok: true },
        { label: 'Livraison', expected: 'Livré', found: 'Refusé 10:45', ok: false },
        { label: 'Retour', expected: 'Bron → Lyon-Est', found: 'Confirmé 15:52', ok: true },
        { label: 'Stock', expected: 'Emplacement', found: 'R-01 (retours)', ok: true },
      ] } }),
  ],
}
