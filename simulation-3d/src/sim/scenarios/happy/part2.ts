/**
 * Happy Flow, étapes 6 à 9 : contrôle, palette, emplacement, préparation.
 */
import { PALLET_REFS } from '../../data/orders'
import { ROLES } from '../../data/parties'
import { actor, addPalletOp, at, callout, highlight, moveAll, movePallet, phase, reception, record, scan, status, track } from '../../engine/ops'
import { serviceList, step, stopRecord, tourRecord } from '../helpers'
import { ORDER, PKGS } from './part1'

export const STOCK_NEIGHBOUR = 'PKG-040'

export const part2 = [
  step('control', 'Contrôle de réception', ROLES.clerk, '17/11 · 10:12', 'depotA-docks',
    'Lucas contrôle l’état des colis en zone de contrôle : ils sont intacts. Les 3 lignes attendues sont reçues, la réception est clôturée et la tournée d’enlèvement 1042 est terminée.', [
      actor('clk-lucas', 'depotA-control'),
      moveAll(PKGS, (s) => at.place('depotA-control', s)),
      phase(PKGS, 'checked'),
      reception(PKGS, { condition: 'intact', status: 'checked' }),
      status('REC-0142', 'closed', { Résultat: '3 attendus · 3 reçus · 0 écart' }),
      status('T1042', 'completed'),
      track(PKGS, 'package.checked', 'Contrôlé — intact'),
      callout('depotA-control', '3/3 reçus · conformes', 'success'),
    ], { panel: { kind: 'discrepancy', title: 'Contrôle de la réception ML-ASN-0142', rows: [
      { label: 'TRC-PKG-001', expected: 'Attendu', found: 'Reçu · intact', ok: true },
      { label: 'TRC-PKG-002', expected: 'Attendu', found: 'Reçu · intact', ok: true },
      { label: 'TRC-PKG-003', expected: 'Attendu', found: 'Reçu · intact', ok: true },
    ] } }),

  step('palletize', 'Mise sur palette', ROLES.clerk, '17/11 · 10:30', 'depotA',
    `Lucas crée la palette ${PALLET_REFS.P1} et y regroupe physiquement les 3 colis, avec TRC-PKG-040 d’une autre commande reçue la veille. Une palette n’appartient à aucune commande : chaque colis garde sa propre identité.`, [
      actor('clk-lucas', 'depotA-palletizing'),
      addPalletOp('PAL-1', PALLET_REFS.P1, at.place('depotA-palletizing', 1)),
      moveAll([...PKGS, STOCK_NEIGHBOUR], (s) => at.pallet('PAL-1', s)),
      phase([...PKGS, STOCK_NEIGHBOUR], 'palletized'),
      scan([...PKGS, STOCK_NEIGHBOUR]),
      track('PAL-1', 'pallet_created', 'Palette créée'),
      track([...PKGS, STOCK_NEIGHBOUR], 'package_palletized', `Mis sur palette ${PALLET_REFS.P1}`),
      highlight('PAL-1'),
    ]),

  step('putaway', 'Mise en emplacement A-01', ROLES.clerk, '17/11 · 10:41', 'racks',
    'La palette est déplacée au chariot jusqu’à l’emplacement A-01 (code-barres LOC-A01). Les colis ne sont pas rangés individuellement : ils sont localisables à travers leur palette.', [
      actor('clk-lucas', 'depotA-racks'),
      movePallet('PAL-1', at.rack('A-01')),
      phase([...PKGS, STOCK_NEIGHBOUR], 'stored'),
      scan('PAL-1'),
      track('PAL-1', 'pallet_stored', 'Palette rangée en A-01'),
      track([...PKGS, STOCK_NEIGHBOUR], 'package.stored', `En stock — A-01 via ${PALLET_REFS.P1}`),
      callout('A-01', `${PALLET_REFS.P1} → A-01`, 'info'),
    ]),

  step('delivery-planning', 'Planification de la livraison', ROLES.planner, '18/11 · 15:00', 'overview',
    'Le service de livraison est affecté à la tournée n° 1043 du 19/11 (VH-02, Sophie Laurent). Une préparation est demandée au dépôt pour cette tournée, au quai d’expédition E1.', [
      record(tourRecord('T1043', '1043', 'confirmed', 'VH-02', 'drv-sophie', '19/11/2026', '1 arrêt — 12 rue des Tilleuls, Bron')),
      record(stopRecord('T1043-S1', 'Arrêt 1 — Claire Martin, Bron', 'pending', serviceList(ORDER, ['LIV']))),
      status(`${ORDER}-S2`, 'planned'),
      status(ORDER, 'planned'),
      track(ORDER, 'tour.planned', 'Livraison planifiée — tournée 1043'),
      highlight('VH-02'),
    ], { panel: { kind: 'tour', recordId: 'T1043' } }),

  step('preparation', 'Préparation de la tournée', ROLES.clerk, '19/11 · 06:40', 'prep',
    'Lucas retrouve la palette en A-01, scanne uniquement les colis de la commande et les dépose en zone de préparation. TRC-PKG-040 (autre commande) reste en stock sur la palette.', [
      actor('clk-lucas', 'depotA-prep'),
      moveAll(PKGS, (s) => at.place('depotA-prep', s)),
      phase(PKGS, 'prepared', 'prepared'),
      scan(PKGS),
      track(PKGS, 'tour.package.prepare', 'Préparé pour la tournée 1043'),
      track(PKGS, 'package_unpalletized', `Retiré de la palette ${PALLET_REFS.P1}`),
      callout(STOCK_NEIGHBOUR, 'Reste en stock (autre commande)', 'info'),
      highlight(STOCK_NEIGHBOUR),
    ]),
]
