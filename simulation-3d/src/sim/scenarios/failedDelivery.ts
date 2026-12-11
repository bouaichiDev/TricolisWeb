/**
 * Scénario F — Livraison échouée : destinataire absent. Le motif est
 * obligatoire, les colis restent « non livrés » à bord, reviennent au dépôt
 * et une nouvelle tentative est planifiée (décision métier).
 */
import { ROLES } from '../data/parties'
import { actor, at, callout, cargo, door, drive, highlight, moveAll, phase, record, scan, status, track } from '../engine/ops'
import { addOrder, addPackage, addRecord } from '../engine/world'
import type { Scenario } from '../model/types'
import { baseWorld, genericRecord, serviceList, step, stopRecord, tourRecord } from './helpers'

const ORDER = 'MLU-2026-000133'
const PKGS = ['PKG-040', 'PKG-041', 'PKG-042']
const REASON = 'Destinataire absent — avis de passage déposé'

export const failedDelivery: Scenario = {
  id: 'failed-delivery',
  code: 'F',
  title: 'Livraison échouée',
  short: 'Livraison échouée',
  description: 'Le destinataire est absent : motif enregistré, colis non livrés, retour au dépôt et nouvelle tentative planifiée.',
  focus: 'PKG-040',
  initial: () => {
    const w = baseWorld('20/11 · 07:50', { 'rcp-client': 'customer-inside', 'pln-ines': 'planning-office' })
    w.vehicles['VH-02'].node = 'depotA-out'
    w.vehicles['VH-02'].cargoOpen = true
    w.doors['depotA-out'] = true
    addOrder(w, ORDER, 'planned', 'planned')
    addRecord(w, tourRecord('T1051', '1051', 'confirmed', 'VH-02', 'drv-sophie', '20/11/2026', '1 arrêt — Julien Roche, Bron'))
    addRecord(w, stopRecord('T1051-S1', 'Arrêt 1 — Julien Roche, Bron', 'pending', serviceList(ORDER, ['LIV'])))
    PKGS.forEach((id, i) => addPackage(w, id, at.vehicle('VH-02', i), { phase: 'loaded', line: 'loaded' }))
    return w
  },
  steps: [
    step('depart', 'Départ effectué', ROLES.driver, '20/11 · 08:00', 'depotA',
      'Les 3 colis sont chargés. Sophie valide le départ de la tournée 1051.', [
        cargo('VH-02', false),
        door('depotA-out', false),
        drive('VH-02', 'j-depotA-out'),
        status('T1051', 'in_progress'),
        phase(PKGS, 'out_for_delivery'),
        track(PKGS, 'tour.depart', 'Départ en livraison'),
      ]),

    step('drive', 'Trajet vers le destinataire', ROLES.driver, '20/11 · 09:15', 'road-east',
      'Le fourgon arrive au 12 rue des Tilleuls (bât. B). L’arrêt passe « arrivé ».', [
        drive('VH-02', 'customer-curb'),
        status('T1051-S1', 'arrived'),
        track(ORDER, 'stop.arrived', 'Chauffeuse arrivée chez le destinataire'),
      ]),

    step('attempt', 'Tentative de livraison', ROLES.driver, '20/11 · 09:18', 'customer',
      'Sophie sonne et appelle Julien Roche : aucune réponse. Elle dépose un avis de passage.', [
        actor('drv-sophie', 'customer-door'),
        callout('customer-door', 'Pas de réponse', 'warning'),
      ]),

    step('reason', 'Enregistrement du motif', ROLES.driver, '20/11 · 09:24', 'customer',
      `Le motif est obligatoire : « ${REASON} ». Le service passe « client injoignable », l’arrêt est passé, les lignes de colis deviennent « non livrées » et les colis restent à bord.`, [
        status(`${ORDER}-S1`, 'customer_no_response', { Motif: REASON }),
        status('T1051-S1', 'skipped', { Motif: REASON }),
        phase(PKGS, 'not_delivered', 'not_delivered'),
        actor('drv-sophie', 'vehicle:VH-02'),
        track(PKGS, 'tour.package.not_delivered', `Non livré — ${REASON}`, 'warning'),
        highlight(PKGS),
      ]),

    step('decision', 'Décision : nouvelle tentative ou retour', ROLES.backoffice, '20/11 · 10:00', 'customer',
      'Le service client joint Julien Roche, qui demande un nouveau passage le lendemain. Sans accord, la règle aurait été un retour au donneur d’ordre.', [
        record(genericRecord('DEC-0133', 'claim', 'Suite à donner — MLU-2026-000133', 'open', { Décision: 'Nouvelle tentative le 21/11, 14:00–16:00' })),
        track(ORDER, 'customer.contacted', 'Destinataire recontacté — nouvelle tentative', 'info'),
      ], { panel: { kind: 'decision', title: 'Suite du processus', options: [
        { label: 'Nouvelle tentative', detail: 'Le destinataire choisit le 21/11 · 14:00–16:00', chosen: true },
        { label: 'Retour au donneur d’ordre', detail: 'Si le destinataire reste injoignable après les tentatives prévues' },
        { label: 'Retrait au dépôt', detail: 'Le destinataire vient chercher ses colis (scénario H)' },
      ] } }),

    step('back', 'Retour au dépôt en fin de tournée', ROLES.driver, '20/11 · 16:30', 'road-east',
      'Sophie termine sa tournée et revient au quai de réception de Lyon-Est avec les colis non livrés.', [
        drive('VH-02', 'depotA-in'),
        door('depotA-in', true),
        cargo('VH-02', true),
      ]),

    step('unload', 'Déchargement des colis non livrés', ROLES.driver, '20/11 · 16:40', 'depotA-docks',
      'Sophie scanne chaque colis au déchargement (« déchargé », en attente de confirmation du dépôt) et soumet son retour de tournée.', [
        actor('drv-sophie', 'depotA-reception'),
        moveAll(PKGS, (s) => at.place('depotA-reception', s)),
        phase(PKGS, 'unloaded', 'unloaded'),
        record(genericRecord('RET-1051', 'tour', 'Retour de tournée 1051', 'submitted', { Lignes: '3 colis non livrés' })),
        scan(PKGS),
        track(PKGS, 'tour.package.unload', 'Déchargé au retour', 'warning'),
      ]),

    step('confirm', 'Confirmation du retour par le dépôt', ROLES.clerk, '20/11 · 16:50', 'depotA-docks',
      'Lucas confirme l’état (« ok ») : les lignes passent « retournées ». La tournée 1051 est clôturée.', [
        actor('clk-lucas', 'depotA-reception'),
        phase(PKGS, 'returned', 'returned'),
        status('RET-1051', 'confirmed', { État: 'ok' }),
        status('T1051', 'completed'),
        track(PKGS, 'tour.return.confirmed', 'Retour confirmé au dépôt'),
      ]),

    step('replan', 'Nouvelle tentative planifiée', ROLES.planner, '21/11 · 06:30', 'prep',
      'Le service est replanifié sur la tournée 1058. Un colis retourné peut repartir dans un nouveau cycle : les 3 colis sont préparés à nouveau.', [
        record(tourRecord('T1058', '1058', 'confirmed', 'VH-02', 'drv-sophie', '21/11/2026', '1 arrêt — Julien Roche, Bron')),
        status(`${ORDER}-S1`, 'planned', { Motif: '' }),
        actor('clk-lucas', 'depotA-prep'),
        moveAll(PKGS, (s) => at.place('depotA-prep', s)),
        phase(PKGS, 'prepared', 'prepared'),
        scan(PKGS),
        track(PKGS, 'tour.package.prepare', 'Préparé pour la tournée 1058 (2e tentative)'),
        callout('depotA-prep', '2e tentative · 21/11', 'info'),
      ]),
  ],
}
