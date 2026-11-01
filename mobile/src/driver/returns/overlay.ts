import { overlayLines } from '@/depot/tours/overlay'
import type { TourLineRow, TourRow } from '@/depot/tours/types'
import type { TargetOperation } from '@/offline/outbox'

import { DELIVER } from '../delivery/overlay'
import { LOAD } from '../tours/operations'

import type { ReturnCodes, ReturnStep, TourReturn, TruckLine, UnloadState } from './types'

export const UNLOAD = 'tour.package.unload'
export const SUBMIT = 'tour.return.submit'

const GESTURES = [LOAD, DELIVER, UNLOAD]
const targets = (operation: TargetOperation, line: TourLineRow) => operation.payload.servicePackageId === line.id
const refused = (operation: TargetOperation | undefined) => operation?.status === 'rejected' || operation?.status === 'conflict'

/** Un déchargement accepté plus récent que le cache (les lignes n'ont pas de version : `updatedAt`). */
export function newer<T extends TourLineRow>(row: T, operation: TargetOperation): T {
  const data = operation.result?.data as Partial<TourLineRow> | undefined
  return typeof data?.updatedAt === 'string' && data.updatedAt > (row.updatedAt ?? '') ? { ...row, ...data } : row
}

function unloadState(mine: TargetOperation[]): UnloadState | null {
  const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
  const last = mine.at(-1)

  if (pending) return { kind: 'pending', operationId: pending.operationId, condition: String(pending.payload.condition), reason: (pending.payload.reason as string | null) ?? null }
  return refused(last) ? { kind: 'refused', operationId: last!.operationId, message: last!.result?.message ?? null } : null
}

/**
 * Les colis de la tournée vus du camion : l'état du serveur, recouvert des
 * chargements et livraisons de l'appareil (comme aux arrêts), puis des
 * déchargements. Un déchargement en attente montre « déchargé » sans rien
 * confirmer ; un déchargement refusé laisse l'état du serveur et son message.
 */
export function truckLines(rows: TourLineRow[], operations: TargetOperation[], codes: ReturnCodes): TruckLine[] {
  const loaded = overlayLines(rows, operations, LOAD).map(({ local: _local, shown, ...line }) => ({ ...line, preparation: shown }))
  const delivered = overlayLines(loaded, operations, DELIVER).map(({ local: _local, shown, ...line }) => ({ ...line, preparation: shown }))

  return delivered.map((row) => {
    const mine = operations.filter((operation) => operation.type === UNLOAD && targets(operation, row))
    const line = mine.filter((operation) => operation.status === 'accepted').reduce(newer, row)
    const unload = unloadState(mine)

    return {
      ...line,
      shown: unload?.kind === 'pending' ? codes.unloaded : line.preparation,
      pending: operations.some((operation) => GESTURES.includes(operation.type) && operation.status === 'pending' && targets(operation, row)),
      unload,
    }
  })
}

/**
 * Où en est le retour : la clôture du dépôt l'emporte, puis la déclaration
 * reçue par le serveur (servie, ou réponse acceptée pas encore redescendue),
 * puis la fin du déchargement en attente d'envoi.
 */
export function returnStep(tour: TourRow & { return?: TourReturn | null }, operations: TargetOperation[]): { step: ReturnStep; submitRefused: string | null } {
  const submits = operations.filter((operation) => operation.type === SUBMIT)
  const answered = submits.filter((operation) => operation.status === 'accepted')
    .map((operation) => (operation.result?.data as { return?: TourReturn | null } | undefined)?.return ?? null).filter((value) => value !== null).at(-1)
  const served = tour.return ?? null
  const reconciledAt = served?.reconciledAt ?? answered?.reconciledAt ?? null
  const submittedAt = served?.submittedAt ?? answered?.submittedAt ?? null
  const last = submits.at(-1)

  const step: ReturnStep = reconciledAt ? 'closed' : submittedAt ? 'submitted' : last?.status === 'pending' ? 'pending' : 'open'
  return { step, submitRefused: step === 'open' && refused(last) ? (last!.result?.message ?? '') : null }
}
