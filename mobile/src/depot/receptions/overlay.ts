import type { TargetOperation } from '@/offline/outbox'

import { refusalText } from '../refusal'

import type { Finding, LocalState, PackageView, Progress, ReceptionPackageRow } from './types'

export const CHECK = 'reception.package.check'

/** Le colis visé par un constat : par son lien, ou par son code-barres. */
export function targets(operation: TargetOperation, pkg: ReceptionPackageRow): boolean {
  const { receptionPackageId, packageBarcode } = operation.payload
  if (typeof receptionPackageId === 'string') return receptionPackageId === pkg.id
  return typeof packageBarcode === 'string' && pkg.barcode !== null && packageBarcode.trim().toLowerCase() === pkg.barcode.toLowerCase()
}

function finding(operation: TargetOperation): Finding {
  const { presence, condition, comment, causeCode } = operation.payload
  return {
    presence: presence === 'missing' ? 'missing' : 'received',
    condition: condition === 'intact' || condition === 'damaged' || condition === 'refused' ? condition : 'unknown',
    comment: typeof comment === 'string' ? comment : null,
    causeCode: typeof causeCode === 'string' ? causeCode : null,
  }
}

/**
 * Une ligne acceptée par le serveur mais pas encore redescendue (la
 * réception des changements a échoué après l'envoi) : la plus récente fait
 * foi à la place du cache, qui n'est jamais modifié.
 */
export function freshest<T extends { version: number }>(row: T, accepted: TargetOperation[]): T {
  return accepted.reduce((best, operation) => {
    const data = operation.result?.data as Partial<T> | undefined
    return typeof data?.version === 'number' && data.version > best.version ? { ...best, ...data } : best
  }, row)
}

/**
 * La version qu'aura le colis après les constats en attente : le serveur ne
 * la change pas pour un constat identique à l'état constaté.
 */
export function versionAfter(pkg: ReceptionPackageRow, pending: TargetOperation[]): number {
  let state = { checked: pkg.checkedAt !== null, presence: pkg.presence as string, condition: pkg.condition as string, comment: pkg.comment, version: pkg.version }
  for (const operation of pending) {
    const next = finding(operation)
    const same = state.checked && state.presence === next.presence && state.condition === next.condition && state.comment === next.comment
    if (!same) state = { checked: true, ...next, version: state.version + 1 }
  }
  return state.version
}

/**
 * Recouvre l'état serveur des colis avec les constats de l'appareil : le
 * dernier en attente l'emporte à l'affichage (marqué « en attente »), un
 * conflit montre les deux valeurs — et, côté agent, son dernier constat,
 * même s'il a été rejeté parce qu'il dépendait du constat en conflit.
 */
export function overlay(packages: ReceptionPackageRow[], operations: TargetOperation[]): PackageView[] {
  const checks = operations.filter((operation) => operation.type === CHECK)

  return packages.map((row) => {
    const mine = checks.filter((operation) => targets(operation, row))
    const pkg = freshest(row, mine.filter((operation) => operation.status === 'accepted'))
    const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
    const conflictAt = mine.findLastIndex((operation) => operation.status === 'conflict')
    let local: LocalState | null = null

    if (pending) local = { kind: 'pending', operationId: pending.operationId, proposed: finding(pending) }
    else if (conflictAt >= 0) {
      const conflict = mine[conflictAt]
      const latest = mine.slice(conflictAt + 1).filter((operation) => operation.status === 'rejected' && operation.result?.code === 'dependency_failed').at(-1)
      local = {
        kind: 'conflict', operationId: conflict.operationId, proposed: finding(latest ?? conflict),
        server: (conflict.result?.current ?? {}) as Partial<ReceptionPackageRow>, message: conflict.result?.message ?? null,
      }
    } else if (mine.at(-1)?.status === 'rejected' && mine.at(-1)?.result?.code !== 'dependency_failed') {
      const rejected = mine.at(-1)!
      local = { kind: 'rejected', operationId: rejected.operationId, message: refusalText(rejected.result) }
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
