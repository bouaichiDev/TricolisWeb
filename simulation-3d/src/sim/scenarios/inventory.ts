/**
 * Scénario I — Inventaire avec écart : un colis attendu en A-03 n'est pas
 * trouvé. L'écart est constaté, soumis puis validé — la validation ne modifie
 * PAS le stock ; le traitement est une décision humaine distincte.
 */
import { PALLET_REFS } from '../data/orders'
import { ROLES } from '../data/parties'
import { actor, at, callout, highlight, phase, record, scan, status, track } from '../engine/ops'
import { addOrder, addPackage, addPallet } from '../engine/world'
import type { Scenario } from '../model/types'
import { baseWorld, genericRecord, step } from './helpers'

const INV = 'INV-8D3K5P2A'
const FOUND_A02 = ['PKG-040', 'PKG-041']
const FOUND_A03 = 'PKG-030'
const LOST = 'PKG-042'

export const inventory: Scenario = {
  id: 'inventory',
  code: 'I',
  title: 'Inventaire avec écart',
  short: 'Inventaire',
  description: 'Inventaire de la zone A : un colis attendu en A-03 est introuvable. Écart constaté, validé sans ajustement automatique, puis traité.',
  focus: LOST,
  initial: () => {
    const w = baseWorld('21/11 · 18:00', { 'clk-lucas': 'depotA-palletizing' })
    addOrder(w, 'MLU-2026-000133', 'ready', 'ready_to_plan')
    addOrder(w, 'MLU-2026-000150', 'ready', ['completed', 'ready_to_plan'])
    addPallet(w, 'PAL-2', PALLET_REFS.P2, at.rack('A-02'))
    addPallet(w, 'PAL-3', PALLET_REFS.P3, at.rack('A-03'))
    FOUND_A02.forEach((id, i) => addPackage(w, id, at.pallet('PAL-2', i), { phase: 'stored' }))
    addPackage(w, FOUND_A03, at.pallet('PAL-3', 0), { phase: 'stored' })
    addPackage(w, LOST, at.none(), { phase: 'stored', ghost: at.pallet('PAL-3', 1) })
    return w
  },
  steps: [
    step('open', 'Ouverture de l’inventaire', ROLES.clerk, '21/11 · 18:05', 'racks',
      `Lucas ouvre l’inventaire ${INV} sur la zone A. Le système attend 4 colis : 2 sur ${PALLET_REFS.P2} (A-02) et 2 sur ${PALLET_REFS.P3} (A-03).`, [
        record(genericRecord(INV, 'inventory', `Inventaire ${INV}`, 'open', { Périmètre: 'Zone A — Lyon-Est', Attendus: '4 colis', Effet: 'Aucun ajustement automatique' })),
        actor('clk-lucas', 'depotA-racks'),
        callout('A-02', '2 attendus', 'info'),
        callout('A-03', '2 attendus', 'info'),
      ]),

    step('scan-a02', 'Comptage de A-02', ROLES.clerk, '21/11 · 18:12', 'racks',
      'Lucas scanne l’emplacement LOC-A02 puis les colis présents : 2 trouvés sur 2 attendus.', [
        scan(FOUND_A02),
        highlight('PAL-2'),
        track(FOUND_A02, 'inventory.found', `Trouvé à l’inventaire ${INV} (A-02)`, 'success'),
        callout('A-02', '2 / 2 trouvés', 'success'),
      ]),

    step('scan-a03', 'Comptage de A-03', ROLES.clerk, '21/11 · 18:18', 'racks',
      'En A-03, seul TRC-PKG-030 est scanné. TRC-PKG-042, attendu sur la même palette, n’est pas là : il apparaît en pointillés, là où le système le croit.', [
        scan(FOUND_A03),
        highlight(LOST),
        track(FOUND_A03, 'inventory.found', `Trouvé à l’inventaire ${INV} (A-03)`, 'success'),
        track(LOST, 'inventory.missing', 'Non trouvé à son emplacement A-03', 'danger'),
        callout(LOST, 'Attendu en A-03 — non trouvé', 'danger'),
      ]),

    step('submit', 'Soumission de l’écart', ROLES.clerk, '21/11 · 18:25', 'racks',
      'L’inventaire est soumis. Les écarts sont calculés : 3 trouvés, 1 manquant, aucun inattendu.', [
        status(INV, 'submitted', { Résultat: '3 trouvés · 1 manquant · 0 inattendu' }),
        highlight(LOST),
      ], { panel: { kind: 'discrepancy', title: `Écarts de l’inventaire ${INV}`, rows: [
        { label: 'A-02 · TRC-PKG-040', expected: 'Attendu', found: 'Trouvé', ok: true },
        { label: 'A-02 · TRC-PKG-041', expected: 'Attendu', found: 'Trouvé', ok: true },
        { label: 'A-03 · TRC-PKG-030', expected: 'Attendu', found: 'Trouvé', ok: true },
        { label: 'A-03 · TRC-PKG-042', expected: 'Attendu', found: 'Manquant', ok: false },
      ] } }),

    step('validate', 'Validation par le responsable', ROLES.backoffice, '22/11 · 08:30', 'racks',
      'Le responsable de dépôt valide l’inventaire. La validation enregistre le constat mais NE MODIFIE PAS le stock : TRC-PKG-042 reste « en stock A-03 » dans le système.', [
        status(INV, 'validated'),
        highlight(LOST),
        callout(LOST, 'Stock inchangé par la validation', 'warning'),
      ], { panel: { kind: 'decision', title: 'Traitement de l’écart', options: [
        { label: 'Recherche physique ciblée', detail: 'Quais, zone d’attente, palettes voisines', chosen: true },
        { label: 'Ouvrir une anomalie « manquant »', detail: 'Décision humaine distincte de la validation', chosen: true },
        { label: 'Ajuster automatiquement le stock', detail: 'Exclu : la validation n’a pas d’effet sur le stock' },
      ] } }),

    step('treat', 'Traitement : anomalie « manquant »', ROLES.backoffice, '22/11 · 10:00', 'racks',
      'Après une recherche infructueuse, le back-office ouvre manuellement une anomalie « manquant » : c’est elle, et non l’inventaire, qui retire le colis de la vue de stock et bloque sa circulation.', [
        record(genericRecord('ANO-0042', 'anomaly', 'Anomalie — TRC-PKG-042', 'open', { Type: 'missing', Source: 'manual', Origine: `Écart d’inventaire ${INV}` })),
        phase(LOST, 'missing'),
        track(LOST, 'anomaly.opened', 'Anomalie « manquant » ouverte (manuelle)', 'danger'),
        callout(LOST, 'Bloqué — anomalie ouverte', 'danger'),
      ]),
  ],
}
