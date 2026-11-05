import type { PackageView } from './types'

export type ReceptionFilter = 'all' | 'todo' | 'issues'

/** Ce que l'agent voit : le constat en attente l'emporte sur l'état du serveur. */
const shown = (pkg: PackageView) => (pkg.local?.kind === 'pending' ? pkg.local.proposed : pkg)

/** Reste à constater : ni par le serveur, ni par un constat en attente d'envoi. */
const remaining = (pkg: PackageView) => pkg.presence === 'expected' && pkg.local?.kind !== 'pending'

const isIssue = (pkg: PackageView) => shown(pkg).presence === 'missing' || shown(pkg).condition === 'damaged' || pkg.local?.kind === 'conflict'

/** Un scan constate d'un geste un colis encore attendu ; il n'efface jamais un constat existant, en attente ou en conflit. */
export function scanDecision(pkg: PackageView): 'receive' | 'already' {
  return pkg.presence === 'expected' && pkg.local?.kind !== 'pending' && pkg.local?.kind !== 'conflict' ? 'receive' : 'already'
}

export function receptionRows(packages: PackageView[], filter: ReceptionFilter): PackageView[] {
  if (filter === 'todo') return packages.filter(remaining)
  if (filter === 'issues') return packages.filter(isIssue)
  return packages
}

export const remainingCount = (packages: PackageView[]) => packages.filter(remaining).length
