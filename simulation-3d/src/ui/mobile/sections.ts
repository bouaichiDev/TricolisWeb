/**
 * Rubrique de l'application mobile ouverte pendant l'étape, d'après ce qui
 * change : mêmes rubriques que les applis Tricolis Dépôt et Chauffeur.
 */
import type { Step, World } from '@/sim/model/types'

const changedTypes = (before: World, after: World) => new Set(
  Object.values(after.records)
    .filter((r) => !before.records[r.id] || before.records[r.id].status !== r.status || JSON.stringify(before.records[r.id].fields) !== JSON.stringify(r.fields))
    .map((r) => (r.id.startsWith('RET-') ? 'return' : r.id.startsWith('PRV-') ? 'provisional' : r.type)),
)

export function depotSection(step: Step, before: World, after: World): string {
  const types = changedTypes(before, after)
  const pkgs = Object.values(after.packages)
  const moved = pkgs.filter((p) => JSON.stringify(before.packages[p.id]?.loc) !== JSON.stringify(p.loc))
  if (step.panel?.kind === 'label') return 'Étiquettes · impression'
  if (step.panel?.kind === 'id-check' || types.has('pickup')) return 'Retraits client'
  if (types.has('inventory')) return 'Inventaires'
  if (types.has('transfer')) return 'Transferts'
  if (types.has('provisional')) return 'Colis provisoire'
  if (types.has('return')) return 'Retours de tournée'
  if (step.panel?.kind === 'photo' || types.has('anomaly') || types.has('claim')) return 'Réception · constat'
  if (types.has('exception') || types.has('reception') || pkgs.some((p) => JSON.stringify(before.packages[p.id]?.reception) !== JSON.stringify(p.reception))) return 'Réceptions'
  if (Object.keys(after.pallets).some((id) => JSON.stringify(before.pallets[id]?.loc) !== JSON.stringify(after.pallets[id].loc))) return 'Palettes et emplacements'
  if (moved.some((p) => p.phase === 'prepared' || p.phase === 'transfer_prepared')) return 'Préparation des tournées'
  if (moved.some((p) => p.loc.kind === 'rack')) return 'Emplacements'
  if (moved.some((p) => p.loc.kind === 'pallet')) return 'Palettes'
  if (pkgs.some((p) => before.packages[p.id]?.phase !== p.phase && p.phase === 'checked')) return 'Réceptions'
  return 'Tableau de bord dépôt'
}

export function driverSection(step: Step, before: World, after: World, kind: string): string {
  const changed = Object.values(after.packages).filter((p) => before.packages[p.id]?.phase !== p.phase)
  const has = (...phases: string[]) => changed.some((p) => phases.includes(p.phase))
  if (kind === 'timer') return 'Arrêt · prestation'
  if (kind === 'collection') return 'Arrêt · encaissement'
  if (kind === 'signature') return 'Arrêt · preuve de livraison'
  if (has('unloaded')) return 'Restitution au dépôt'
  if (has('not_delivered', 'refused')) return 'Arrêt · échec de livraison'
  if (has('loaded', 'transfer_loaded')) return 'Chargement du camion'
  if (has('out_for_delivery') && kind !== 'route') return 'Départ de tournée'
  if (has('picked_up')) return 'Arrêt · enlèvement'
  if (has('delivered')) return 'Arrêt · livraison'
  if (kind === 'route') return 'Itinéraire'
  if (kind === 'scan') return 'Scanner'
  return step.title
}
