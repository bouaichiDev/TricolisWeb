/**
 * Scénario J — Livraison avec prestations : livraison, montage chronométré
 * (exécution démarrée puis terminée) et encaissement déclaré par la
 * chauffeuse, validé séparément par le back-office.
 */
import { ROLES } from '../data/parties'
import { actor, at, callout, cargo, door, drive, moveAll, phase, record, scan, status, track } from '../engine/ops'
import { addOrder, addPackage, addRecord } from '../engine/world'
import type { Scenario } from '../model/types'
import { baseWorld, genericRecord, serviceList, step, stopRecord, tourRecord } from './helpers'

const ORDER = 'ABC-2026-000057'
const PKGS = ['PKG-010', 'PKG-011']
const [LIV, MON, ENC] = [1, 2, 3].map((n) => `${ORDER}-S${n}`)

export const services: Scenario = {
  id: 'services',
  code: 'J',
  title: 'Livraison avec prestations',
  short: 'Prestations',
  description: 'Livraison d’une armoire avec montage chronométré et encaissement : déclaré par la chauffeuse, puis validé par le back-office.',
  focus: 'PKG-010',
  initial: () => {
    const w = baseWorld('19/11 · 08:40', { 'rcp-client': 'customer-inside' })
    w.vehicles['VH-02'].node = 'depotA-out'
    addOrder(w, ORDER, 'planned', ['planned', 'planned', 'planned'])
    addRecord(w, tourRecord('T1060', '1060', 'confirmed', 'VH-02', 'drv-sophie', '19/11/2026', '1 arrêt — Julien Roche, Bron'))
    addRecord(w, stopRecord('T1060-S1', 'Arrêt 1 — Julien Roche, Bron', 'pending', serviceList(ORDER, ['LIV', 'MON', 'ENC'])))
    addRecord(w, genericRecord('COL-0057', 'collection', 'Encaissement — ABC-2026-000057', 'pending', { 'Montant attendu': '1 250,00 €', Service: ENC }))
    PKGS.forEach((id, i) => addPackage(w, id, at.vehicle('VH-02', i), { phase: 'loaded', line: 'loaded' }))
    return w
  },
  steps: [
    step('depart', 'Départ et trajet', ROLES.driver, '19/11 · 09:30', 'road-east',
      'Sophie valide le départ de la tournée 1060 et rejoint Julien Roche. L’arrêt porte 3 services : livraison, montage et encaissement.', [
        drive('VH-02', 'customer-curb'),
        door('depotA-out', false),
        status('T1060', 'in_progress'),
        status('T1060-S1', 'arrived'),
        phase(PKGS, 'out_for_delivery'),
        track(PKGS, 'tour.depart', 'Départ en livraison'),
      ]),

    step('deliver', 'Livraison des colis', ROLES.driver, '19/11 · 10:35', 'customer',
      'Sophie scanne et livre les 2 colis de l’armoire. Le service de livraison est terminé ; les autres services restent à exécuter.', [
        actor('drv-sophie', 'customer-door'),
        actor('rcp-client', 'customer-porch'),
        cargo('VH-02', true),
        moveAll(PKGS, (s) => at.place('customer-door', s)),
        phase(PKGS, 'delivered', 'delivered'),
        status(LIV, 'completed'),
        status('T1060-S1', 'in_progress'),
        scan(PKGS),
        track(PKGS, 'package.delivered', 'Livré à Julien Roche', 'success'),
      ]),

    step('start', 'Démarrage du montage', ROLES.driver, '19/11 · 10:42', 'customer',
      'Sophie démarre la prestation « Montage armoire » : une exécution est ouverte et le chronomètre se lance (heure de l’appareil acceptée dans la tolérance).', [
        status(MON, 'in_progress'),
        record(genericRecord('EXE-0057', 'execution', 'Exécution — Montage armoire', 'started', { Début: '10:42', Service: MON })),
        actor('drv-sophie', 'customer-inside'),
        moveAll(PKGS, () => at.none()),
        track(ORDER, 'tour.service.start', 'Montage démarré'),
      ], { panel: { kind: 'timer', recordId: 'EXE-0057', from: '10:42', to: '10:42' } }),

    step('work', 'Intervention en cours', ROLES.driver, '19/11 · 11:31', 'customer',
      'Montage du caisson, pose des portes et réglage des charnières. Le chronomètre tourne pendant l’intervention.', [
        callout('customer-door', 'Montage en cours', 'info'),
      ], { duration: 6000, panel: { kind: 'timer', recordId: 'EXE-0057', from: '10:42', to: '11:31' } }),

    step('end', 'Fin du montage', ROLES.driver, '19/11 · 11:31', 'customer',
      'Sophie termine la prestation : 49 minutes, tous les éléments montés. Le service de montage est terminé.', [
        status('EXE-0057', 'ended', { Fin: '11:31', Durée: '49 min', Éléments: 'Armoire · fait · Quincaillerie · fait' }),
        status(MON, 'completed'),
        actor('drv-sophie', 'customer-door'),
        track(ORDER, 'tour.service.end', 'Montage terminé — 49 min', 'success'),
      ], { panel: { kind: 'timer', recordId: 'EXE-0057', from: '10:42', to: '11:31' } }),

    step('collect', 'Encaissement déclaré', ROLES.driver, '19/11 · 11:36', 'customer',
      'Julien Roche règle 1 250,00 € par carte. Sophie déclare l’encaissement : il est « déclaré », pas encore validé — l’argent n’est réputé encaissé qu’après contrôle du back-office.', [
        record(genericRecord('DCL-0057', 'collection', 'Déclaration d’encaissement', 'declared', { Montant: '1 250,00 €', Moyen: 'Terminal de paiement (card_terminal)', Déclarant: 'Sophie Laurent' })),
        status(ENC, 'in_progress'),
        track(ORDER, 'tour.collection.declare', 'Encaissement déclaré : 1 250,00 €', 'warning'),
      ], { panel: { kind: 'collection', recordId: 'DCL-0057' } }),

    step('pod', 'Preuve et clôture de l’arrêt', ROLES.recipient, '19/11 · 11:40', 'customer',
      'Julien Roche signe la preuve de livraison couvrant la livraison et le montage. L’arrêt est terminé.', [
        record(genericRecord('POD-0057', 'pod', 'Preuve de livraison — arrêt 1', 'recorded', { Destinataire: 'Julien Roche', Signature: 'Oui', Photos: '2 (armoire montée)' })),
        status(ENC, 'completed'),
        status('T1060-S1', 'completed'),
        track(PKGS, 'tour.stop.proof', 'Preuve de livraison signée', 'success'),
      ], { panel: { kind: 'pod', recipient: 'Julien Roche', mode: 'signature' } }),

    step('validate', 'Validation par le back-office', ROLES.backoffice, '20/11 · 09:15', 'overview',
      'Le lendemain, le back-office rapproche la déclaration du relevé du terminal et la valide : l’encaissement attendu passe « soldé ». Un rejet aurait exigé un motif et rendu le montant de nouveau dû.', [
        drive('VH-02', 'parking-2'),
        actor('drv-sophie', 'vehicle:VH-02'),
        actor('rcp-client', 'customer-inside'),
        cargo('VH-02', false),
        status('DCL-0057', 'validated', { Validé: '20/11 · 09:15 — Thomas Petit (back-office)' }),
        status('COL-0057', 'settled'),
        status('T1060', 'completed'),
        status(ORDER, 'completed'),
        track(ORDER, 'collection.validated', 'Encaissement validé par le back-office', 'success'),
      ], { panel: { kind: 'collection', recordId: 'DCL-0057' } }),
  ],
}
