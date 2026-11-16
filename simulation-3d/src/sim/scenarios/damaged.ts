/**
 * Scénario C — Colis endommagé : constat à la réception (cause + photo),
 * anomalie ouverte automatiquement, réclamation, isolement et décision.
 */
import { PALLET_REFS } from '../data/orders'
import { ROLES } from '../data/parties'
import { actor, addPalletOp, at, callout, highlight, move, moveAll, patchPackage, phase, reception, record, scan, status, track } from '../engine/ops'
import type { Scenario } from '../model/types'
import { genericRecord, step } from './helpers'
import { arrivalStep, INBOUND_ORDER, INBOUND_PKGS, inboundWorld } from './inbound'

const HURT = 'PKG-031'
const OK = ['PKG-030', 'PKG-032']

export const damaged: Scenario = {
  id: 'damaged',
  code: 'C',
  title: 'Colis endommagé',
  short: 'Dommage',
  description: 'Un colis arrive écrasé : photo, anomalie, réclamation, isolement et décision (accepter sous réserve, traiter, refuser ou retourner).',
  focus: HURT,
  initial: () => inboundWorld(),
  steps: [
    arrivalStep('VH-01 arrive au quai R1 avec la commande MLU-2026-000150 (3 colis attendus).'),

    step('scan', 'Déchargement et scan', ROLES.clerk, '17/11 · 10:02', 'depotA-docks',
      'Les 3 colis sont reconnus et reçus. Au déchargement, Lucas remarque qu’un carton est enfoncé sur un angle.', [
        moveAll(INBOUND_PKGS, (s) => at.place('depotA-reception', s)),
        phase(INBOUND_PKGS, 'received'),
        reception(INBOUND_PKGS, { presence: 'received' }),
        patchPackage(HURT, { damaged: true }),
        scan(INBOUND_PKGS),
        track(INBOUND_PKGS, 'package.received', 'Reçu au dépôt Lyon-Est', 'success'),
        highlight(HURT),
      ], { crew: { carrier: 'drv-karim', scanner: 'clk-lucas' } }),

    step('photo', 'Constat et photo du dommage', ROLES.clerk, '17/11 · 10:05', 'depotA-docks',
      'En zone de contrôle, Lucas déclare l’état « endommagé » : cause « écrasé », commentaire et photo obligatoires. Les deux autres colis sont intacts.', [
        actor('clk-lucas', 'depotA-control'),
        moveAll(INBOUND_PKGS, (s) => at.place('depotA-control', s)),
        phase(OK, 'checked'),
        reception(OK, { condition: 'intact', status: 'checked' }),
        phase(HURT, 'damaged'),
        reception(HURT, { condition: 'damaged', status: 'checked' }),
        track(HURT, 'reception.damaged', 'Constat : carton écrasé (photo jointe)', 'danger'),
        highlight(HURT),
      ], { panel: { kind: 'photo', packageId: HURT, cause: 'crushed — écrasé sur l’angle avant, contenu à vérifier' } }),

    step('anomaly', 'Anomalie et réclamation', ROLES.clerk, '17/11 · 10:07', 'depotA-docks',
      'L’état « endommagé » ouvre automatiquement une anomalie colis (source : réception). Une réclamation est enregistrée pour le donneur d’ordre, avec les photos.', [
        record(genericRecord('ANO-0031', 'anomaly', 'Anomalie — TRC-PKG-031', 'open', { Type: 'damaged', Source: 'reception', Cause: 'crushed' })),
        record(genericRecord('CLM-0031', 'claim', 'Réclamation — Maison Lumière', 'open', { Client: 'Maison Lumière', Commande: INBOUND_ORDER, Type: 'damaged', Photos: '2 (claim_photo)' })),
        track(HURT, 'anomaly.opened', 'Anomalie « endommagé » ouverte', 'danger'),
        track(HURT, 'claim.created', 'Réclamation enregistrée', 'warning'),
      ]),

    step('isolate', 'Isolement du colis', ROLES.clerk, '17/11 · 10:10', 'depotA',
      'Le colis endommagé est isolé en zone d’attente / litiges pour ne pas partir par erreur en préparation.', [
        move(HURT, at.place('depotA-waiting', 0)),
        actor('clk-lucas', 'depotA-waiting'),
        status('REC-0150', 'closed', { Résultat: '3 attendus · 3 reçus · 1 endommagé' }),
        callout(HURT, 'Isolé — en attente de décision', 'danger'),
      ]),

    step('decision', 'Décision sur le colis', ROLES.backoffice, '17/11 · 11:30', 'depotA',
      'Le back-office examine l’anomalie avec Maison Lumière. Les issues possibles dépendent des règles métier : ici, le client accepte la livraison sous réserve après vérification du contenu.', [
        status('ANO-0031', 'investigating'),
        highlight(HURT),
      ], { panel: { kind: 'decision', title: 'Décisions possibles', options: [
        { label: 'Accepter sous réserve', detail: 'Contenu vérifié intact, réserve notée — le colis reprend son flux', chosen: true },
        { label: 'Traiter / reconditionner', detail: 'Reconditionnement au dépôt puis remise en flux' },
        { label: 'Refuser', detail: 'Refusé en réception : non compté reçu, non stocké' },
        { label: 'Retourner à l’expéditeur', detail: 'Le colis repart chez Maison Lumière' },
      ] } }),

    step('store', 'Suite du flux', ROLES.clerk, '17/11 · 11:45', 'racks',
      `Les colis intacts sont mis sur la palette ${PALLET_REFS.P2} en A-02. Le colis endommagé, accepté sous réserve, est rangé à part en R-02 jusqu’à la régularisation de l’anomalie.`, [
        addPalletOp('PAL-2', PALLET_REFS.P2, at.rack('A-02')),
        moveAll(OK, (s) => at.pallet('PAL-2', s)),
        phase(OK, 'stored'),
        move(HURT, at.rack('R-02')),
        status('ANO-0031', 'regularization_pending', { Décision: 'Accepté sous réserve' }),
        actor('clk-lucas', 'depotA-racks'),
        scan([...OK, HURT]),
        track(OK, 'package.stored', `En stock — A-02 via ${PALLET_REFS.P2}`),
        track(HURT, 'package.stored', 'Rangé en R-02 (sous réserve)', 'warning'),
        callout('R-02', 'Sous réserve', 'warning'),
      ]),
  ],
}
