/**
 * Scénario A — Code-barres inconnu : un colis attendu arrive avec une
 * étiquette externe non reconnue ; le magasinier l'associe au bon colis
 * (`package_barcodes`), imprime une étiquette ZPL et le rescanne.
 */
import { ROLES } from '../data/parties'
import { actor, at, callout, highlight, move, moveAll, patchPackage, phase, reception, record, scan, status, track } from '../engine/ops'
import type { Scenario } from '../model/types'
import { genericRecord, step } from './helpers'
import { arrivalStep, INBOUND_ORDER, inboundWorld } from './inbound'

const EXT = 'EXT-7731-0042-FR'
const OK = ['PKG-030', 'PKG-032']
const ODD = 'PKG-031'

export const unknownBarcode: Scenario = {
  id: 'unknown-barcode',
  code: 'A',
  title: 'Code-barres inconnu',
  short: 'Code-barres inconnu',
  description: 'Un colis attendu porte un code externe non reconnu : recherche, association du code, étiquette Tricolis ZPL, puis scan normal.',
  focus: ODD,
  initial: () => inboundWorld(undefined, (w) => {
    w.packages[ODD].label = 'external'
    w.packages[ODD].externalLabel = EXT
  }),
  steps: [
    arrivalStep('VH-01 arrive au quai R1 avec les 3 colis de la commande MLU-2026-000150. Lucas ouvre la réception attendue ML-ASN-0150.'),

    step('scan', 'Scan de réception', ROLES.clerk, '17/11 · 10:02', 'depotA-docks',
      `Deux colis sont reconnus. Le troisième porte uniquement l’étiquette d’un prestataire amont : le code ${EXT} ne correspond à aucun colis Tricolis. Une exception de réception est ouverte.`, [
        moveAll(['PKG-030', ODD, 'PKG-032'], (s) => at.place('depotA-reception', s)),
        phase(OK, 'received'),
        reception(OK, { presence: 'received' }),
        phase(ODD, 'unknown_code'),
        scan(['PKG-030', ODD, 'PKG-032']),
        record(genericRecord('EXC-0001', 'exception', `Exception — code ${EXT}`, 'open', { 'Code scanné': EXT, Réception: 'ML-ASN-0150', Dépôt: 'DEP-LYS' })),
        track(OK, 'package.received', 'Reçu au dépôt Lyon-Est', 'success'),
        track(ODD, 'reception.unknown_code', `Code inconnu scanné : ${EXT}`, 'warning'),
        highlight(ODD),
        callout(ODD, `Code inconnu : ${EXT}`, 'warning'),
      ], { crew: { carrier: 'drv-karim', scanner: 'clk-lucas' } }),

    step('search', 'Recherche du colis Tricolis', ROLES.clerk, '17/11 · 10:06', 'depotA-docks',
      'Lucas met le colis de côté en zone de contrôle et recherche sur le terminal : même donneur d’ordre, même réception, un seul colis attendu encore non reçu — TRC-PKG-031 (« Applique murale × 2 »), dont le contenu correspond.', [
        move(ODD, at.place('depotA-control', 0)),
        actor('clk-lucas', 'depotA-control'),
        highlight(ODD),
      ], { panel: { kind: 'decision', title: 'Résultat de la recherche', options: [
        { label: 'TRC-PKG-031 — Applique murale × 2', detail: 'Réception ML-ASN-0150 · attendu, non reçu · 6 kg', chosen: true },
        { label: 'Créer un colis provisoire', detail: 'Seulement si aucun colis attendu ne correspond (scénario B)' },
        { label: 'Rattacher à une autre réception', detail: 'Si le colis appartient à un autre arrivage' },
      ] } }),

    step('associate', 'Association du code externe', ROLES.clerk, '17/11 · 10:08', 'depotA-docks',
      `Le code ${EXT} est enregistré comme alias actif de TRC-PKG-031 (motif : étiquette externe non conforme). L’exception de réception est résolue.`, [
        patchPackage(ODD, { aliases: [EXT] }),
        status('EXC-0001', 'resolved', { Issue: 'Code associé au colis TRC-PKG-031' }),
        track(ODD, 'package.alias.add', `Code externe ${EXT} associé`, 'info'),
      ]),

    step('label', 'Impression de l’étiquette Tricolis', ROLES.clerk, '17/11 · 10:09', 'depotA-docks',
      'Lucas imprime une étiquette Tricolis au format ZPL (100 × 150 mm, Code 128) et la colle sur le carton. Le motif d’impression est tracé dans l’historique des étiquettes.', [
        patchPackage(ODD, { label: 'tricolis' }),
        track(ODD, 'label.printed', 'Étiquette ZPL imprimée (external_non_compliant)', 'info'),
      ], { panel: { kind: 'label', packageId: ODD, reason: 'external_non_compliant' } }),

    step('rescan', 'Scan normal et contrôle', ROLES.clerk, '17/11 · 10:12', 'depotA-docks',
      'Le colis est rescanné avec sa nouvelle étiquette : il est reconnu comme les autres. Les 3 colis sont contrôlés intacts et la réception est clôturée.', [
        moveAll(['PKG-030', ODD, 'PKG-032'], (s) => at.place('depotA-control', s)),
        phase(ODD, 'received'),
        reception(ODD, { presence: 'received' }),
        scan(ODD),
        track(ODD, 'package.received', 'Reçu au dépôt Lyon-Est', 'success'),
        callout('depotA-control', '3/3 reçus · code associé', 'success'),
      ]),

    step('close', 'Clôture de la réception', ROLES.clerk, '17/11 · 10:15', 'depotA',
      'Les colis sont contrôlés intacts. Le scan du code externe retrouvera désormais directement TRC-PKG-031.', [
        phase(['PKG-030', ODD, 'PKG-032'], 'checked'),
        reception(['PKG-030', ODD, 'PKG-032'], { condition: 'intact', status: 'checked' }),
        status('REC-0150', 'closed', { Résultat: '3 attendus · 3 reçus · 1 code externe associé' }),
        track(INBOUND_ORDER, 'reception.closed', 'Réception clôturée', 'success'),
      ]),
  ],
}
