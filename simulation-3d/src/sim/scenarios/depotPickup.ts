/**
 * Scénario H — Retrait client au dépôt : un mandataire vient chercher un
 * colis. Vérification d'identité (4 derniers caractères seulement), scan,
 * signature : preuve de remise sans arrêt de tournée.
 */
import { ROLES } from '../data/parties'
import { actor, at, callout, highlight, move, phase, record, scan, status, track } from '../engine/ops'
import { addOrder, addPackage } from '../engine/world'
import type { Scenario } from '../model/types'
import { baseWorld, genericRecord, step } from './helpers'

const ORDER = 'TNV-2026-000325'
const PKG = 'PKG-025'

export const depotPickup: Scenario = {
  id: 'depot-pickup',
  code: 'H',
  title: 'Retrait client au dépôt',
  short: 'Retrait au dépôt',
  description: 'Un mandataire récupère un colis au comptoir : vérification, scan, preuve de remise. Le colis sort du stock sans tournée.',
  focus: PKG,
  initial: () => {
    const w = baseWorld('18/11 · 09:00', { 'rcp-client': 'depotA-entrance', 'clk-lucas': 'depotA-racks' })
    addOrder(w, ORDER, 'ready', 'ready_to_plan')
    addPackage(w, PKG, at.rack('A-12', 1), { phase: 'stored' })
    return w
  },
  steps: [
    step('arrive', 'Arrivée au comptoir', ROLES.recipient, '18/11 · 09:05', 'counter',
      'Marc Martin se présente au comptoir de Lyon-Est pour retirer le colis de Claire Martin (commande TNV-2026-000325, service « Retrait au dépôt »).', [
        actor('rcp-client', 'depotA-counter-out'),
        actor('clk-lucas', 'depotA-counter-in'),
        highlight(PKG),
        track(ORDER, 'pickup.requested', 'Mandataire présent au comptoir'),
      ]),

    step('verify', 'Vérification des informations', ROLES.clerk, '18/11 · 09:07', 'counter',
      'Lucas vérifie le nom du destinataire, la qualité du retirant (mandataire) et sa pièce d’identité. Seuls le type de pièce et ses 4 derniers caractères sont enregistrés.', [
        callout('depotA-counter', 'Identité vérifiée', 'success'),
      ], { panel: { kind: 'id-check', recipient: 'Marc Martin', role: 'Mandataire de Claire Martin', document: 'Carte nationale d’identité · ···· 7K42' } }),

    step('fetch', 'Recherche du colis en stock', ROLES.clerk, '18/11 · 09:10', 'counter',
      'Le colis est localisé en A-12. Lucas le récupère et l’apporte au comptoir.', [
        actor('clk-lucas', 'depotA-racks'),
        move(PKG, at.place('depotA-counter', 0)),
        phase(PKG, 'prepared', 'prepared'),
        scan(PKG),
        track(PKG, 'package.picked', 'Sorti de l’emplacement A-12'),
      ]),

    step('handover', 'Scan, signature et remise', ROLES.clerk, '18/11 · 09:13', 'counter',
      'Le colis est scanné au comptoir, le mandataire signe. Le retrait est « complet » : preuve de remise sans arrêt de tournée, ligne « livrée », mouvement package_picked_up.', [
        actor('clk-lucas', 'depotA-counter-in'),
        scan(PKG),
        phase(PKG, 'handed', 'delivered'),
        record(genericRecord('DPK-0325', 'pickup', 'Retrait au dépôt — TNV-2026-000325', 'complete', {
          Retirant: 'Marc Martin (mandataire)', Pièce: 'CNI · ···· 7K42', Ligne: 'TRC-PKG-025 · remis', Signature: 'Oui',
        })),
        record(genericRecord('POD-0325', 'pod', 'Preuve de remise (sans arrêt)', 'recorded', { Destinataire: 'Marc Martin pour Claire Martin', 'Arrêt de tournée': 'Aucun (retrait au dépôt)' })),
        status(`${ORDER}-S1`, 'completed'),
        track(PKG, 'package_picked_up', 'Remis au mandataire — retrait au dépôt', 'success'),
      ], { panel: { kind: 'pod', recipient: 'Marc Martin (mandataire)', mode: 'signature' } }),

    step('leave', 'Sortie du stock', ROLES.system, '18/11 · 09:15', 'counter',
      'Le mandataire repart avec le colis : il n’est plus physiquement au dépôt et aucune tournée de livraison n’a été nécessaire.', [
        move(PKG, at.none()),
        actor('rcp-client', 'hidden'),
        status(ORDER, 'completed'),
        track(ORDER, 'order.completed', 'Commande terminée', 'success'),
        callout('depotA-counter', 'Sorti du stock sans tournée', 'success'),
      ]),
  ],
}
