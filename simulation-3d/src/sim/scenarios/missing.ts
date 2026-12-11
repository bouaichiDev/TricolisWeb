/**
 * Scénario D — Colis manquant : 3 colis attendus, 2 arrivent. La ligne
 * manquante reste « attendue » puis passe « manquante » ; le colis n'est
 * jamais représenté comme physiquement présent (contour en pointillés).
 */
import { PALLET_REFS } from '../data/orders'
import { ROLES } from '../data/parties'
import { actor, addPalletOp, at, callout, highlight, moveAll, patchPackage, phase, reception, record, scan, status, track } from '../engine/ops'
import type { Scenario } from '../model/types'
import { genericRecord, step } from './helpers'
import { arrivalStep, INBOUND_ORDER, inboundWorld } from './inbound'

const ARRIVED = ['PKG-030', 'PKG-032']
const LOST = 'PKG-031'

export const missing: Scenario = {
  id: 'missing',
  code: 'D',
  title: 'Colis manquant à la réception',
  short: 'Colis manquant',
  description: 'Trois colis attendus, deux arrivent : contrôle, écart constaté, réception partielle et anomalie, sans faire apparaître le colis absent.',
  focus: LOST,
  initial: () => inboundWorld(ARRIVED),
  steps: [
    arrivalStep('VH-01 arrive au quai R1. La réception ML-ASN-0150 annonce 3 colis.', [
      callout('depotA-reception', '3 colis attendus', 'info'),
    ]),

    step('scan', 'Déchargement et scan', ROLES.clerk, '17/11 · 10:02', 'depotA-docks',
      'Seuls 2 cartons sont dans le camion. Ils sont scannés et reçus. La ligne de TRC-PKG-031 reste « attendue » : rien n’a été scanné pour elle.', [
        moveAll(ARRIVED, (s) => at.place('depotA-reception', s)),
        phase(ARRIVED, 'received'),
        reception(ARRIVED, { presence: 'received' }),
        scan(ARRIVED),
        track(ARRIVED, 'package.received', 'Reçu au dépôt Lyon-Est', 'success'),
        callout('depotA-reception', '2 / 3 scannés', 'warning'),
      ], { crew: { carrier: 'drv-karim', scanner: 'clk-lucas' } }),

    step('control', 'Contrôle de réception et écart', ROLES.clerk, '17/11 · 10:08', 'depotA-docks',
      'À la clôture, Lucas déclare la ligne manquante. La réception passe « partielle ». TRC-PKG-031 n’apparaît qu’en pointillés : il est attendu par le système mais absent du dépôt.', [
        actor('clk-lucas', 'depotA-control'),
        moveAll(ARRIVED, (s) => at.place('depotA-control', s)),
        phase(ARRIVED, 'checked'),
        reception(ARRIVED, { condition: 'intact', status: 'checked' }),
        phase(LOST, 'missing'),
        reception(LOST, { presence: 'missing', status: 'checked' }),
        patchPackage(LOST, { ghost: at.place('depotA-reception', 2) }),
        status('REC-0150', 'partial', { Résultat: '3 attendus · 2 reçus · 1 manquant' }),
        track(LOST, 'reception.missing', 'Manquant à la réception', 'danger'),
        highlight(LOST),
      ], { panel: { kind: 'discrepancy', title: 'Contrôle de la réception ML-ASN-0150', rows: [
        { label: 'TRC-PKG-030', expected: 'Attendu', found: 'Reçu · intact', ok: true },
        { label: 'TRC-PKG-031', expected: 'Attendu', found: 'Non reçu', ok: false },
        { label: 'TRC-PKG-032', expected: 'Attendu', found: 'Reçu · intact', ok: true },
      ] } }),

    step('anomaly', 'Anomalie et information du donneur d’ordre', ROLES.backoffice, '17/11 · 10:20', 'depotA',
      'Une anomalie « manquant » est ouverte : elle retire le colis de la vue de stock et bloque sa circulation. Maison Lumière est informée de l’écart.', [
        record(genericRecord('ANO-0031M', 'anomaly', 'Anomalie — TRC-PKG-031', 'open', { Type: 'missing', Source: 'reception', Réception: 'ML-ASN-0150' })),
        track(LOST, 'anomaly.opened', 'Anomalie « manquant » ouverte', 'danger'),
        track(INBOUND_ORDER, 'customer.notified', 'Écart signalé à Maison Lumière', 'warning'),
        callout(LOST, 'Attendu — non reçu', 'danger'),
      ]),

    step('store', 'Les colis reçus poursuivent leur flux', ROLES.clerk, '17/11 · 10:35', 'racks',
      `Les 2 colis reçus sont mis sur la palette ${PALLET_REFS.P2} en A-02. Le stock du dépôt ne compte que les colis physiquement présents.`, [
        addPalletOp('PAL-2', PALLET_REFS.P2, at.rack('A-02')),
        moveAll(ARRIVED, (s) => at.pallet('PAL-2', s)),
        phase(ARRIVED, 'stored'),
        actor('clk-lucas', 'depotA-racks'),
        scan(ARRIVED),
        status('ANO-0031M', 'investigating', { Enquête: 'Vérification chez l’expéditeur et dans le véhicule' }),
        track(ARRIVED, 'package.stored', `En stock — A-02 via ${PALLET_REFS.P2}`),
        callout('A-02', '2 colis en stock', 'info'),
      ]),
  ],
}
