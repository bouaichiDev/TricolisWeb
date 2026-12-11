/**
 * Happy Flow, étapes 1 à 5 : commande, planification, enlèvement, transport
 * jusqu'au dépôt, réception.
 */
import { ROLES } from '../../data/parties'
import { makePackage } from '../../engine/world'
import { actor, at, cargo, door, drive, moveAll, phase, reception, record, scan, spawn, status, track, callout, highlight } from '../../engine/ops'
import { orderOp, receptionRecord, serviceList, step, stopRecord, tourRecord } from '../helpers'

export const ORDER = 'MLU-2026-000142'
export const PKGS = ['PKG-001', 'PKG-002', 'PKG-003']

export const part1 = [
  step('order', 'Création de la commande', ROLES.shipper, '16/11 · 16:20', 'shipper',
    'Maison Lumière (donneur d’ordre) crée la commande MLU-2026-000142 depuis son portail : client, adresses de chargement et de livraison, contacts, services, articles et 3 colis. L’import de l’avis d’expédition crée en parallèle la réception attendue au dépôt Lyon-Est.', [
      orderOp(ORDER, 'confirmed', ['ready_to_plan', 'ready_to_plan']),
      ...PKGS.map((id, i) => spawn(makePackage(id, at.place('shipper-stock', i), { phase: 'announced' }))),
      record(receptionRecord('REC-0142', 'ML-ASN-0142', 'expected', 'Maison Lumière', 'DEP-LYS — Lyon-Est', '17/11')),
      reception(PKGS, { reception: 'REC-0142' }),
      track([ORDER, ...PKGS], 'order.created', 'Commande créée — 3 colis annoncés'),
      highlight(PKGS),
    ], { panel: { kind: 'order', recordId: ORDER } }),

  step('planning', 'Planification de l’enlèvement', ROLES.planner, '16/11 · 17:05', 'overview',
    'La planificatrice affecte le service d’enlèvement à la tournée n° 1042 du 17/11 : véhicule VH-01 (porteur 12 t) et chauffeur Karim Benali. La livraison sera planifiée séparément, une fois les colis au dépôt.', [
      record(tourRecord('T1042', '1042', 'confirmed', 'VH-01', 'drv-karim', '17/11/2026', '1 arrêt — Maison Lumière (enlèvement)')),
      record(stopRecord('T1042-S1', 'Arrêt 1 — Maison Lumière, Décines', 'pending', serviceList(ORDER, ['ENL']))),
      status(`${ORDER}-S1`, 'planned'),
      status(ORDER, 'partially_planned'),
      track(ORDER, 'tour.planned', 'Enlèvement planifié — tournée 1042'),
      highlight('VH-01'),
      callout('VH-01', 'Tournée 1042 · Karim Benali', 'info'),
    ], { panel: { kind: 'tour', recordId: 'T1042' } }),

  step('pickup-drive', 'Départ vers le donneur d’ordre', ROLES.driver, '17/11 · 08:10', 'road-west',
    'Karim valide le départ de la tournée 1042 et se rend chez Maison Lumière. À son arrivée, il signale l’arrêt comme « arrivé » dans l’application mobile.', [
      status('T1042', 'in_progress'),
      drive('VH-01', 'shipper-dock'),
      status('T1042-S1', 'arrived'),
      door('shipper-dock', true),
      track(ORDER, 'stop.arrived', 'Chauffeur arrivé chez le donneur d’ordre'),
    ]),

  step('pickup-scan', 'Scan des colis au quai', ROLES.driver, '17/11 · 08:32', 'shipper',
    'Paul (expédition Maison Lumière) présente les 3 colis au quai. Karim scanne chaque étiquette : la commande et ses colis sont reconnus.', [
      actor('drv-karim', 'shipper-dock'),
      actor('shp-paul', 'shipper-dock-out'),
      status(`${ORDER}-S1`, 'in_progress'),
      moveAll(PKGS, (s) => at.place('shipper-dock', s)),
      scan(PKGS),
      track(PKGS, 'package.scanned', 'Colis scanné à l’enlèvement'),
    ], { crew: { carrier: 'shp-paul', scanner: 'drv-karim' } }),

  step('pickup-load', 'Chargement dans le camion', ROLES.driver, '17/11 · 08:40', 'shipper',
    'Les colis sont chargés dans VH-01. Le service d’enlèvement est terminé : les colis sont désormais sous la responsabilité de Tricolis.', [
      cargo('VH-01', true),
      moveAll(PKGS, (s) => at.vehicle('VH-01', s)),
      phase(PKGS, 'picked_up'),
      status(`${ORDER}-S1`, 'completed'),
      status('T1042-S1', 'completed'),
      status(ORDER, 'in_progress'),
      track(PKGS, 'package.picked_up', 'Enlevé chez Maison Lumière', 'success'),
    ], { crew: { carrier: 'drv-karim' } }),

  step('linehaul', 'Transport vers le dépôt Lyon-Est', ROLES.driver, '17/11 · 09:25', 'road-west',
    'VH-01 quitte le quai et rejoint le dépôt Tricolis Lyon-Est. Les colis voyagent dans la caisse : leur localisation suit le véhicule.', [
      actor('drv-karim', 'vehicle:VH-01'),
      actor('shp-paul', 'shipper-office'),
      cargo('VH-01', false),
      door('shipper-dock', false),
      drive('VH-01', 'depotA-in'),
      phase(PKGS, 'in_transit'),
      track(PKGS, 'package.in_transit', 'En route vers le dépôt Lyon-Est'),
    ]),

  step('dock-arrival', 'Arrivée au quai de réception', ROLES.clerk, '17/11 · 09:52', 'depotA-docks',
    'Le camion se présente au quai R1. Lucas, magasinier, ouvre la porte de quai puis la réception attendue ML-ASN-0142 : elle passe de « attendue » à « en cours ».', [
      door('depotA-in', true),
      cargo('VH-01', true),
      actor('drv-karim', 'depotA-reception'),
      status('REC-0142', 'in_progress'),
      track(ORDER, 'reception.started', 'Réception ouverte au dépôt Lyon-Est'),
    ]),

  step('reception-scan', 'Déchargement et scan de réception', ROLES.clerk, '17/11 · 10:05', 'depotA-docks',
    'Chaque colis est déchargé et scanné : la ligne de réception passe de « attendu » à « reçu ». Le colis est maintenant physiquement au dépôt.', [
      moveAll(PKGS, (s) => at.place('depotA-reception', s)),
      phase(PKGS, 'received'),
      reception(PKGS, { presence: 'received' }),
      scan(PKGS),
      track(PKGS, 'package.received', 'Reçu au dépôt Lyon-Est', 'success'),
    ], { crew: { carrier: 'drv-karim', scanner: 'clk-lucas' } }),
]
