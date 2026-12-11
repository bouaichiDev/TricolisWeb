/**
 * Happy Flow, étapes 10 et 11 : chargement, départ, livraison, finalisation.
 */
import { ROLES } from '../../data/parties'
import { actor, at, callout, cargo, door, drive, moveAll, phase, record, scan, status, track } from '../../engine/ops'
import { genericRecord, step } from '../helpers'
import { ORDER, PKGS } from './part1'

export const part3 = [
  step('dock-out', 'Mise à quai du véhicule de livraison', ROLES.driver, '19/11 · 07:30', 'prep',
    'Sophie présente le fourgon VH-02 au quai d’expédition E1. Les colis sont préparés mais pas encore chargés.', [
      drive('VH-02', 'depotA-out'),
      door('depotA-out', true),
      cargo('VH-02', true),
    ]),

  step('loading', 'Chargement — scan au quai', ROLES.driver, '19/11 · 07:42', 'prep',
    'Sophie scanne chaque colis préparé et le charge dans le fourgon : « préparé » devient « chargé ». Le départ n’est pas encore validé.', [
      actor('drv-sophie', 'depotA-dock-out'),
      moveAll(PKGS, (s) => at.vehicle('VH-02', s)),
      phase(PKGS, 'loaded', 'loaded'),
      scan(PKGS),
      track(PKGS, 'tour.package.load', 'Chargé dans VH-02'),
      callout('VH-02', '3/3 chargés · départ non validé', 'warning'),
    ]),

  step('departure', 'Départ effectué', ROLES.driver, '19/11 · 07:55', 'depotA',
    'Sophie valide le départ : la tournée 1043 passe « en cours ». Les colis sont désormais en livraison.', [
      actor('drv-sophie', 'vehicle:VH-02'),
      cargo('VH-02', false),
      door('depotA-out', false),
      drive('VH-02', 'j-depotA-out'),
      status('T1043', 'in_progress'),
      phase(PKGS, 'out_for_delivery'),
      track(PKGS, 'tour.depart', 'Départ en livraison', 'info'),
    ]),

  step('delivery-drive', 'Trajet vers le destinataire', ROLES.driver, '19/11 · 14:10', 'road-east',
    'Le fourgon rejoint le 12 rue des Tilleuls à Bron. L’arrêt passe « arrivé ».', [
      drive('VH-02', 'customer-curb'),
      status('T1043-S1', 'arrived'),
      track(ORDER, 'stop.arrived', 'Chauffeuse arrivée chez le destinataire'),
    ]),

  step('delivery-scan', 'Scan et remise des colis', ROLES.driver, '19/11 · 14:18', 'customer',
    'Sophie scanne les 3 colis et les remet à Claire Martin, destinataire (à ne pas confondre avec Maison Lumière, donneur d’ordre). Aucune prestation complémentaire sur cette commande.', [
      actor('drv-sophie', 'customer-door'),
      actor('rcp-client', 'customer-porch'),
      cargo('VH-02', true),
      moveAll(PKGS, (s) => at.place('customer-door', s)),
      status('T1043-S1', 'in_progress'),
      status(`${ORDER}-S2`, 'in_progress'),
      scan(PKGS),
      track(PKGS, 'tour.package.deliver', 'Colis scanné chez le destinataire'),
    ]),

  step('pod', 'Preuve de livraison', ROLES.recipient, '19/11 · 14:22', 'customer',
    'Claire Martin signe sur le terminal ; Sophie photographie les colis remis. La preuve de livraison est enregistrée et les colis passent « livrés ».', [
      record(genericRecord('POD-0142', 'pod', 'Preuve de livraison — arrêt 1', 'recorded', {
        Destinataire: 'Claire Martin', Signature: 'Oui (signataire informé)', Photos: '1 photo des colis', 'Livré le': '19/11/2026 14:22',
      })),
      phase(PKGS, 'delivered', 'delivered'),
      status(`${ORDER}-S2`, 'completed'),
      status('T1043-S1', 'completed'),
      track(PKGS, 'package.delivered', 'Livré — signé par Claire Martin', 'success'),
    ], { panel: { kind: 'pod', recipient: 'Claire Martin', mode: 'signature' } }),

  step('finalize', 'Finalisation', ROLES.system, '19/11 · 17:40', 'overview',
    'Sophie termine sa tournée et rentre au dépôt ; la commande est terminée. Ce parcours passe par un dépôt, mais une commande peut aussi être livrée en direct, sans réception ni stockage.', [
      actor('drv-sophie', 'vehicle:VH-02'),
      actor('rcp-client', 'customer-inside'),
      moveAll(PKGS, () => at.none()),
      cargo('VH-02', false),
      drive('VH-02', 'parking-2'),
      status('T1043', 'completed'),
      status(ORDER, 'completed'),
      track(ORDER, 'order.completed', 'Commande terminée', 'success'),
      callout('customer-door', 'Livraison confirmée', 'success'),
    ]),
]
