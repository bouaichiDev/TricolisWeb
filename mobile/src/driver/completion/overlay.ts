import type { TourRow } from '@/depot/tours/types'
import type { TargetOperation } from '@/offline/outbox'

import type { CompletionState } from './types'

export const COMPLETE_TOUR = 'tour.complete'

const closures = (operations: TargetOperation[]) => operations.filter((operation) => operation.type === COMPLETE_TOUR)

/** Où en est la clôture : une acceptée le reste ; sinon la dernière écrite dit tout. */
export function completionState(operations: TargetOperation[]): CompletionState {
  const mine = closures(operations)
  if (mine.some((operation) => operation.status === 'accepted')) return { kind: 'accepted' }

  const last = mine.at(-1)
  if (last === undefined) return { kind: 'none' }
  return last.status === 'pending' ? { kind: 'pending', operationId: last.operationId } : { kind: 'refused', message: last.result?.message ?? '' }
}

/**
 * La tournée recouverte de l'accusé de la clôture, avant le retour des
 * changements. Une clôture en attente ne change rien : elle n'est pas confirmée.
 * Une fois le statut servi, c'est le cache qui fait foi (retour déclaré depuis…).
 */
export function withClosure<T extends TourRow>(tour: T, operations: TargetOperation[]): T {
  const answer = closures(operations).find((operation) => operation.status === 'accepted')?.result?.data as Partial<T> | undefined
  if (answer?.status === undefined || answer.status === tour.status) return tour

  const { status, actualEndAt, returnOnly, return: tourReturn } = answer as Partial<TourRow>
  return { ...tour, status, actualEndAt, returnOnly, return: tourReturn }
}
