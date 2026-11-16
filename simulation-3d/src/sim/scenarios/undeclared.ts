/**
 * Scénario B — Colis non déclaré : un carton arrive sans fiche. Le
 * magasinier crée un colis provisoire `TRC-P-…`, imprime son étiquette, le
 * place en zone d'attente ; le back-office le rapproche ensuite d'une commande.
 */
import { ROLES } from '../data/parties'
import { actor, at, callout, highlight, move, moveAll, patchPackage, phase, reception, record, scan, status, track } from '../engine/ops'
import { makeLoosePackage } from '../engine/world'
import type { Scenario } from '../model/types'
import { genericRecord, step } from './helpers'
import { arrivalStep, INBOUND_ORDER, INBOUND_PKGS, inboundWorld } from './inbound'

const BOX = 'BOX-X'
const PROV = 'TRC-P-4F7KQ2ZD'

export const undeclared: Scenario = {
  id: 'undeclared',
  code: 'B',
  title: 'Colis non déclaré',
  short: 'Colis non déclaré',
  description: 'Un carton physique arrive sans fiche : création d’un colis provisoire, étiquette, zone d’attente puis rapprochement avec une commande.',
  focus: BOX,
  initial: () => inboundWorld(INBOUND_PKGS, (w) => {
    w.packages[BOX] = makeLoosePackage(BOX, 'Carton sans étiquette', at.vehicle('VH-01', 3), 'in_transit')
  }),
  steps: [
    arrivalStep('VH-01 arrive avec 4 cartons alors que la réception ML-ASN-0150 en annonce 3.'),

    step('scan', 'Scan de réception', ROLES.clerk, '17/11 · 10:02', 'depotA-docks',
      'Les 3 colis attendus sont reconnus. Le quatrième carton ne porte aucun code exploitable et ne correspond à aucune fiche : il n’existe pas encore dans Tricolis.', [
        moveAll([...INBOUND_PKGS, BOX], (s) => at.place('depotA-reception', s)),
        phase(INBOUND_PKGS, 'received'),
        reception(INBOUND_PKGS, { presence: 'received' }),
        phase(BOX, 'unknown_code'),
        scan([...INBOUND_PKGS, BOX]),
        track(INBOUND_PKGS, 'package.received', 'Reçu au dépôt Lyon-Est', 'success'),
        record(genericRecord('EXC-0002', 'exception', 'Exception — carton sans fiche', 'open', { Réception: 'ML-ASN-0150', Constat: 'Carton physique non annoncé, sans étiquette' })),
        track(BOX, 'reception.exception', 'Carton sans fiche détecté', 'warning'),
        highlight(BOX),
        callout(BOX, 'Aucune fiche correspondante', 'warning'),
      ], { crew: { carrier: 'drv-karim', scanner: 'clk-lucas' } }),

    step('provisional', 'Création d’un colis provisoire', ROLES.clerk, '17/11 · 10:06', 'depotA-docks',
      `Lucas crée un colis provisoire depuis le terminal : référence ${PROV}, état intact, photo du carton. L’exception est résolue par une création exceptionnelle.`, [
        actor('clk-lucas', 'depotA-reception'),
        patchPackage(BOX, { reference: PROV, provisional: true, barcode: PROV }),
        phase(BOX, 'provisional'),
        record(genericRecord('PRV-0001', 'exception', `Colis provisoire ${PROV}`, 'pending', { État: 'intact', Créé: 'Depuis le scan de réception', Rapprochement: 'À faire' })),
        status('EXC-0002', 'resolved', { Issue: 'exceptional_creation' }),
        track(BOX, 'package.provisional_created', `Colis provisoire ${PROV} créé`, 'warning'),
      ]),

    step('label', 'Impression de son étiquette', ROLES.clerk, '17/11 · 10:07', 'depotA-docks',
      'Une étiquette « provisoire » ZPL est imprimée et collée : le carton est désormais scannable et traçable.', [
        patchPackage(BOX, { label: 'tricolis' }),
        scan(BOX),
        track(BOX, 'label.printed', 'Étiquette provisoire imprimée (new)', 'info'),
      ], { panel: { kind: 'label', packageId: BOX, reason: 'new' } }),

    step('waiting', 'Mise en zone d’attente', ROLES.clerk, '17/11 · 10:10', 'depotA',
      'Le colis provisoire est placé en zone d’attente : il ne peut être ni préparé ni chargé tant qu’il n’est pas rapproché. Les 3 colis attendus poursuivent leur flux normal.', [
        move(BOX, at.place('depotA-waiting', 0)),
        moveAll(INBOUND_PKGS, (s) => at.place('depotA-control', s)),
        phase(INBOUND_PKGS, 'checked'),
        reception(INBOUND_PKGS, { condition: 'intact', status: 'checked' }),
        status('REC-0150', 'closed', { Résultat: '3 attendus · 3 reçus · 1 carton non déclaré' }),
        actor('clk-lucas', 'depotA-waiting'),
        callout('depotA-waiting', 'En attente de rapprochement', 'warning'),
      ]),

    step('reconcile', 'Rapprochement avec la commande', ROLES.backoffice, '17/11 · 14:30', 'depotA',
      'Le back-office contacte Maison Lumière : le carton est un complément de la commande MLU-2026-000150 oublié dans l’avis d’expédition. Le colis provisoire est rapproché du client et de la commande.', [
        patchPackage(BOX, { orderId: INBOUND_ORDER, line: 'pending' }),
        status('PRV-0001', 'reconciled', { Rapprochement: `Maison Lumière · ${INBOUND_ORDER}` }),
        phase(BOX, 'received'),
        track(BOX, 'package.reconciled', `Rapproché de ${INBOUND_ORDER}`, 'success'),
      ], { panel: { kind: 'decision', title: 'Rapprochement du colis provisoire', options: [
        { label: `Commande ${INBOUND_ORDER}`, detail: 'Maison Lumière confirme un 4e carton (applique de rechange)', chosen: true },
        { label: 'Autre client du dépôt', detail: 'Si l’enquête désigne un autre donneur d’ordre' },
        { label: 'Retour au fournisseur', detail: 'Si aucun client ne revendique le carton' },
      ] } }),

    step('release', 'Remise en flux', ROLES.clerk, '17/11 · 14:45', 'depotA',
      'Rapproché, le colis quitte la zone d’attente et rejoint les autres colis de la commande en zone de contrôle.', [
        move(BOX, at.place('depotA-control', 3)),
        phase(BOX, 'checked'),
        scan(BOX),
        actor('clk-lucas', 'depotA-control'),
        track(BOX, 'package.checked', 'Contrôlé — intact'),
      ]),
  ],
}
