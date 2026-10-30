import type { TargetOperation } from '@/offline/outbox'

import type { Finding, LocalState, PackageView, Progress, ReceptionPackageRow } from './types'

export const CHECK = 'reception.package.check'

/** Le colis visé par un constat : par son lien, ou par son code-barres. */
export function targets(operation: TargetOperation, pkg: ReceptionPackageRow): boolean {
  const { receptionPackageId, packageBarcode } = operation.payload
  if (typeof receptionPackageId === 'string') return receptionPackageId === pkg.id
  return typeof packageBarcode === 'string' && pkg.barcode !== null && packageBarcode.trim().toLowerCase() === pkg.barcode.toLowerCase()
}

function finding(operation: TargetOperation): Finding {
  const { presence, condition, comment } = operation.payload
  return {
    presence: presence === 'missing' ? 'missing' : 'received',
    condition: condition === 'intact' || condition === 'damaged' ? condition : 'unknown',
    comment: typeof comment === 'string' ? comment : null,
  }
}

/**
 * Recouvre l'état serveur des colis avec les constats de l'appareil : le
 * dernier en attente l'emporte à l'affichage (marqué « en attente »), un
 * conflit montre les deux valeurs. L'état serveur n'est jamais modifié.
 */
export function overlay(packages: ReceptionPackageRow[], operations: TargetOperation[]): PackageView[] {
  const checks = operations.filter((operation) => operation.type === CHECK)

  return packages.map((pkg) => {
    const mine = checks.filter((operation) => targets(operation, pkg))
    const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
    const conflict = mine.filter((operation) => operation.status === 'conflict').at(-1)
    let local: LocalState | null = null

    if (pending) local = { kind: 'pending', operationId: pending.operationId, proposed: finding(pending) }
    else if (conflict) {
      local = {
        kind: 'conflict', operationId: conflict.operationId, proposed: finding(conflict),
        server: (conflict.result?.current ?? {}) as Partial<ReceptionPackageRow>, message: conflict.result?.message ?? null,
      }
    }

    return { ...pkg, local }
  })
}

/** La progression vue par l'agent : un constat en attente compte déjà, signalé à part. */
export function progress(packages: PackageView[]): Progress {
  const result: Progress = { total: packages.length, received: 0, missing: 0, damaged: 0, waiting: 0, conflicts: 0 }

  for (const pkg of packages) {
    const shown = pkg.local?.kind === 'pending' ? pkg.local.proposed : pkg
    if (shown.presence === 'received') result.received++
    if (shown.presence === 'missing') result.missing++
    if (shown.condition === 'damaged') result.damaged++
    if (pkg.local?.kind === 'pending') result.waiting++
    if (pkg.local?.kind === 'conflict') result.conflicts++
  }

  return result
}
