/**
 * Scénario E — Transfert entre dépôts : Lyon-Est → Grenoble. Le transfert
 * `TRF-…` est préparé, chargé, expédié (ce qui crée la réception attendue à
 * destination), puis reçu et rangé au dépôt B.
 */
import { PALLET_REFS } from '../data/orders'
import { ROLES } from '../data/parties'
import { actor, at, callout, cargo, door, drive, moveAll, phase, reception, record, scan, status, track } from '../engine/ops'
import { addOrder, addPackage, addPallet } from '../engine/world'
import type { Op, Scenario } from '../model/types'
import { baseWorld, genericRecord, receptionRecord, step } from './helpers'

const PKGS = ['PKG-020', 'PKG-021']
const TRF = 'TRF-5M2Q8K1C'

const dismantle = (): Op => (w) => {
  w.pallets['PAL-3'].status = 'dismantled'
  w.pallets['PAL-3'].loc = at.none()
}

export const transfer: Scenario = {
  id: 'transfer',
  code: 'E',
  title: 'Transfert entre dépôts',
  short: 'Transfert',
  description: 'Deux colis stockés à Lyon-Est sont transférés vers le dépôt de Grenoble : préparation, scan au départ, transport, réception et rangement.',
  focus: 'PKG-020',
  initial: () => {
    const w = baseWorld('18/11 · 13:00', { 'clk-nadia': 'depotB-reception', 'pln-ines': 'planning-office' })
    addOrder(w, 'TNV-2026-000318', 'ready', 'ready_to_plan')
    addPallet(w, 'PAL-3', PALLET_REFS.P3, at.rack('A-03'))
    PKGS.forEach((id, i) => addPackage(w, id, at.pallet('PAL-3', i), { phase: 'stored' }))
    return w
  },
  steps: [
    step('create', 'Création du transfert', ROLES.planner, '18/11 · 13:10', 'racks',
      `La planification crée le transfert ${TRF} du dépôt Lyon-Est vers Grenoble, plus proche du destinataire. Les 2 colis y sont inscrits (lignes « prévues »).`, [
        record(genericRecord(TRF, 'transfer', `Transfert ${TRF}`, 'preparing', {
          Départ: 'DEP-LYS — Lyon-Est', Arrivée: 'DEP-GRE — Grenoble', Transport: 'Navette VH-01 (référence libre)', Lignes: 'TRC-PKG-020, TRC-PKG-021 · prévues',
        })),
        track(PKGS, 'transfer.created', `Inscrit au transfert ${TRF}`),
        callout('A-03', 'À transférer vers Grenoble', 'info'),
      ]),

    step('prepare', 'Préparation au quai d’expédition', ROLES.clerk, '18/11 · 13:40', 'prep',
      `Lucas retrouve la palette en A-03, scanne les 2 colis et les dépose au quai d’expédition. La palette ${PALLET_REFS.P3}, vide, est démontée.`, [
        actor('clk-lucas', 'depotA-dispatch'),
        moveAll(PKGS, (s) => at.place('depotA-dispatch', s)),
        phase(PKGS, 'transfer_prepared'),
        dismantle(),
        scan(PKGS),
        track(PKGS, 'package_unpalletized', `Retiré de la palette ${PALLET_REFS.P3}`),
        track('PAL-3', 'pallet_dismantled', 'Palette démontée (vide)'),
      ]),

    step('dock', 'Mise à quai de la navette', ROLES.driver, '18/11 · 14:05', 'prep',
      'Karim présente le porteur VH-01 au quai d’expédition E1.', [
        drive('VH-01', 'depotA-out'),
        door('depotA-out', true),
        cargo('VH-01', true),
      ]),

    step('load', 'Scan au départ et chargement', ROLES.clerk, '18/11 · 14:15', 'prep',
      'Chaque colis est scanné au chargement : seuls les colis inscrits au transfert sont acceptés. Les lignes passent « chargées ».', [
        actor('drv-karim', 'depotA-dock-out'),
        moveAll(PKGS, (s) => at.vehicle('VH-01', s)),
        phase(PKGS, 'transfer_loaded'),
        scan(PKGS),
        status(TRF, 'preparing', { Lignes: 'TRC-PKG-020, TRC-PKG-021 · chargées' }),
        track(PKGS, 'transfer.loaded', 'Chargé pour transfert'),
        callout('VH-01', 'Hors transfert = refusé au scan', 'info'),
      ]),

    step('ship', 'Expédition du transfert', ROLES.clerk, '18/11 · 14:25', 'depotA',
      'Lucas expédie le transfert : il passe « expédié ». Les colis quittent le stock de Lyon-Est (mouvement package_transferred_out) et une réception attendue est créée automatiquement à Grenoble.', [
        status(TRF, 'shipped', { Lignes: 'TRC-PKG-020, TRC-PKG-021 · expédiées' }),
        phase(PKGS, 'transfer_shipped'),
        record(receptionRecord('REC-TRF', `TRF-5M2Q8K1C-TNV`, 'expected', 'TechNova Distribution', 'DEP-GRE — Grenoble', '18/11')),
        reception(PKGS, { reception: 'REC-TRF', presence: 'expected', condition: 'unknown', status: 'pending' }),
        actor('drv-karim', 'vehicle:VH-01'),
        cargo('VH-01', false),
        door('depotA-out', false),
        track(PKGS, 'package_transferred_out', 'Sorti du stock Lyon-Est (transfert)'),
      ]),

    step('drive', 'Transport vers Grenoble', ROLES.driver, '18/11 · 15:40', 'transfer',
      'La navette rejoint le dépôt de Grenoble. Nadia ouvre la réception attendue.', [
        drive('VH-01', 'depotB-in'),
        door('depotB-in', true),
        status('REC-TRF', 'in_progress'),
        track(PKGS, 'package.in_transit', 'En route vers le dépôt Grenoble'),
      ]),

    step('receive', 'Réception au dépôt B', ROLES.clerk, '18/11 · 15:55', 'depotB',
      'Nadia décharge et scanne les colis : la réception est clôturée. Le transfert est considéré « reçu » (statut déduit des réceptions clôturées).', [
        cargo('VH-01', true),
        actor('clk-nadia', 'depotB-reception'),
        moveAll(PKGS, (s) => at.place('depotB-reception', s)),
        phase(PKGS, 'received'),
        reception(PKGS, { presence: 'received', condition: 'intact', status: 'checked' }),
        status('REC-TRF', 'closed'),
        scan(PKGS),
        track(PKGS, 'package.received', 'Reçu au dépôt Grenoble', 'success'),
      ]),

    step('store', 'Rangement à Grenoble', ROLES.clerk, '18/11 · 16:05', 'depotB',
      'Les colis sont rangés directement à l’emplacement B-01. Leur localisation physique est désormais le dépôt de Grenoble.', [
        actor('clk-nadia', 'depotB-racks'),
        moveAll(PKGS, (s) => at.rack('B-01', s)),
        phase(PKGS, 'stored'),
        scan(PKGS),
        track(PKGS, 'package_stored', 'En stock — Grenoble, B-01', 'success'),
        callout('B-01', 'Transfert reçu', 'success'),
      ]),
  ],
}
