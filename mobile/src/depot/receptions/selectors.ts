import type { PackageView } from './types'

export type ReceptionFilter = 'all' | 'todo' | 'issues'

/** Les colis d'une commande de la réception, et combien sont constatés (le « P: x/y » du dossier). */
export interface OrderGroup {
  id: string
  number: string | null
  total: number
  done: number
}

/** Ce que l'agent voit : le constat en attente l'emporte sur l'état du serveur. */
const shown = (pkg: PackageView) => (pkg.local?.kind === 'pending' ? pkg.local.proposed : pkg)

/** Reste à constater : ni par le serveur, ni par un constat en attente d'envoi. */
const remaining = (pkg: PackageView) => pkg.presence === 'expected' && pkg.local?.kind !== 'pending'

const isIssue = (pkg: PackageView) => shown(pkg).presence === 'missing' || ['damaged', 'refused'].includes(shown(pkg).condition) || pkg.local?.kind === 'conflict'

const sameCode = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase() && b.trim() !== ''

/** Un scan constate d'un geste un colis encore attendu ; il n'efface jamais un constat existant, en attente ou en conflit. */
export function scanDecision(pkg: PackageView): 'receive' | 'already' {
  return pkg.presence === 'expected' && pkg.local?.kind !== 'pending' && pkg.local?.kind !== 'conflict' ? 'receive' : 'already'
}

/** Les colis du filtre, et de la commande choisie s'il y en a une. */
export function receptionRows(packages: PackageView[], filter: ReceptionFilter, orderId: string | null = null): PackageView[] {
  const inOrder = orderId === null ? packages : packages.filter((pkg) => pkg.order?.id === orderId)
  if (filter === 'todo') return inOrder.filter(remaining)
  if (filter === 'issues') return inOrder.filter(isIssue)
  return inOrder
}

export const remainingCount = (packages: PackageView[]) => packages.filter(remaining).length

/** Les commandes de la réception, dans l'ordre de leurs numéros ; une ligne sans commande servie n'en crée pas. */
export function orderGroups(packages: PackageView[]): OrderGroup[] {
  const groups = new Map<string, OrderGroup>()
  for (const pkg of packages) {
    if (!pkg.order) continue
    const group = groups.get(pkg.order.id) ?? { id: pkg.order.id, number: pkg.order.number, total: 0, done: 0 }
    group.total++
    if (!remaining(pkg)) group.done++
    groups.set(pkg.order.id, group)
  }
  return [...groups.values()].sort((a, b) => (a.number ?? '').localeCompare(b.number ?? ''))
}

/** La commande dont le numéro a été scanné, s'il en est une de la réception. */
export const findOrder = (packages: PackageView[], code: string) => orderGroups(packages).find((group) => sameCode(group.number, code)) ?? null

/** Les colis vus reçus (serveur ou constat en attente). */
export const receivedPackages = (packages: PackageView[]) => packages.filter((pkg) => shown(pkg).presence === 'received')

/** Reçus mais pas rangés : `located` dit si le colis a un emplacement (serveur ou rangement en attente). Informatif. */
export const unstoredCount = (packages: PackageView[], located: (packageId: string) => boolean) =>
  receivedPackages(packages).filter((pkg) => pkg.packageId === undefined || !located(pkg.packageId)).length
