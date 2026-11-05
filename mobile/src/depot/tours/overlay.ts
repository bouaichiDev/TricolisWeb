import type { TargetOperation } from '@/offline/outbox'

import { refusalText } from '../refusal'

import type { LineState, LineView, PreparationCodes, TourLineRow, TourProgress } from './types'

export const PREPARE = 'tour.package.prepare'
export const PREPARE_PHOTO = 'tour.package.photo'

const targets = (operation: TargetOperation, line: TourLineRow) => operation.payload.servicePackageId === line.id

/** Le rang d'une ligne dans la tournée : une ligne sans arrêt (replanifiée) vient après les autres. */
export const stopRank = (line: TourLineRow) => line.stop.sequence ?? Number.MAX_SAFE_INTEGER

/** Une préparation acceptée plus récente que le cache (les lignes n'ont pas de version : `updatedAt`). */
function newer(row: TourLineRow, operation: TargetOperation): TourLineRow {
  const data = operation.result?.data as Partial<TourLineRow> | undefined
  return typeof data?.updatedAt === 'string' && data.updatedAt > (row.updatedAt ?? '') ? { ...row, ...data } : row
}

/**
 * Recouvre les lignes serveur des préparations de l'appareil : la dernière en
 * attente l'emporte à l'affichage ; un conflit montre l'état serveur et le
 * dernier choix de l'agent, même rejeté parce qu'il en dépendait. Le cache
 * n'est jamais modifié.
 */
export function overlayLines(rows: TourLineRow[], operations: TargetOperation[], type: string = PREPARE): LineView[] {
  const prepares = operations.filter((operation) => operation.type === type)

  return rows.map((row) => {
    const mine = prepares.filter((operation) => targets(operation, row))
    const line = mine.filter((operation) => operation.status === 'accepted').reduce(newer, row)
    const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
    const conflictAt = mine.findLastIndex((operation) => operation.status === 'conflict')
    let local: LineState | null = null

    if (pending) {
      local = { kind: 'pending', operationId: pending.operationId, status: String(pending.payload.status), comment: (pending.payload.comment as string | null) ?? null }
    } else if (conflictAt >= 0) {
      const conflict = mine[conflictAt]
      const latest = mine.slice(conflictAt + 1).filter((operation) => operation.status === 'rejected' && operation.result?.code === 'dependency_failed').at(-1)
      local = {
        kind: 'conflict', operationId: conflict.operationId, proposed: String((latest ?? conflict).payload.status),
        server: (conflict.result?.current ?? {}) as Partial<TourLineRow>, message: conflict.result?.message ?? null,
      }
    } else if (mine.at(-1)?.status === 'rejected') {
      const rejected = mine.at(-1)!
      local = { kind: 'rejected', operationId: rejected.operationId, proposed: String(rejected.payload.status), message: refusalText(rejected.result) }
    }

    return { ...line, local, shown: local?.kind === 'pending' ? local.status : line.preparation }
  })
}

/** Sans les codes servis (référentiel ancien), rien n'est compté prêt ni signalé. */
export function progressOf(lines: LineView[], codes: PreparationCodes): TourProgress {
  const known = codes.ready !== '' && codes.pending !== ''
  return {
    total: lines.length,
    ready: lines.filter((line) => line.shown === codes.ready || (codes.loaded !== undefined && line.shown === codes.loaded)).length,
    anomalies: known ? lines.filter((line) => line.shown !== codes.ready && line.shown !== codes.pending && line.shown !== codes.loaded).length : 0,
    waiting: lines.filter((line) => line.local?.kind === 'pending').length,
    conflicts: lines.filter((line) => line.local?.kind === 'conflict').length,
  }
}
