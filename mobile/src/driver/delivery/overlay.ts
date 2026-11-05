import type { TargetOperation } from '@/offline/outbox'

import { type CollectionRow, collectionView } from './collection'
import type { ServiceRow, ServiceView, StopRow, Waiting } from './types'

export const ARRIVE = 'tour.stop.arrive'
export const COMPLETE = 'tour.stop.complete'
export const SKIP = 'tour.stop.skip'
export const DELIVER = 'tour.package.deliver'
export const START = 'tour.service.start'
export const END = 'tour.service.end'
export const CLOSE = 'tour.service.close'
export const PROOF = 'tour.stop.proof'
export const CLAIM = 'tour.claim.create'

const KINDS: Record<string, Exclude<Waiting, null>> = { [ARRIVE]: 'arrive', [COMPLETE]: 'complete', [SKIP]: 'skip' }

/**
 * L'arrêt vu par le chauffeur : son état serveur, plus le dernier geste de
 * l'appareil pas encore accusé. Rien n'est confirmé localement : « arrivé »
 * en attente ouvre la livraison, sans prétendre que le serveur l'a reçu.
 */
export function stopState(stop: StopRow, operations: TargetOperation[]) {
  const mine = operations.filter((operation) => operation.payload.stopId === stop.id && KINDS[operation.type] !== undefined)
  const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
  const last = mine.at(-1)
  const waiting: Waiting = pending ? KINDS[pending.type] : null
  const arrived = waiting === 'arrive' || stop.can.complete
  const closed = waiting === 'complete' || waiting === 'skip'

  return {
    waiting,
    next: { arrive: !closed && waiting !== 'arrive' && stop.can.arrive, complete: !closed && arrived, skip: !closed && stop.can.skip },
    refused: last?.status === 'rejected' || last?.status === 'conflict' ? (last.result?.message ?? '') : null,
    // Arrivé (même en attente) et pas encore terminé ni passé sur l'appareil.
    reached: arrived && !closed,
  }
}

/** Les services de l'arrêt, recouverts du début, de la fin, de l'issue et de la preuve saisis sur l'appareil. */
export function serviceStates(services: ServiceRow[], operations: TargetOperation[]): ServiceView[] {
  return services.map((service) => {
    const mine = operations.filter((operation) => operation.payload.orderServiceId === service.id)
    const pending = (type: string) => mine.filter((operation) => operation.type === type && operation.status === 'pending').at(-1)
    const accepted = (type: string) => mine.filter((operation) => operation.type === type && operation.status === 'accepted').at(-1)
    const proofs = mine.filter((operation) => operation.type === PROOF)
    const claims = mine.filter((operation) => operation.type === CLAIM)
    const last = mine.filter((operation) => operation.type !== CLAIM).at(-1)
    const lastClaim = claims.at(-1)

    return {
      ...service,
      pendingStatus: (pending(CLOSE)?.payload.status as string | undefined) ?? null,
      pendingStart: pending(START)?.occurredAt ?? null,
      pendingEnd: pending(END)?.occurredAt ?? null,
      answeredStart: service.execution?.startedAt ? null : (accepted(START)?.occurredAt ?? null),
      answeredEnd: service.execution?.endedAt ? null : (accepted(END)?.occurredAt ?? null),
      proof: service.proofRecorded || proofs.some((operation) => operation.status === 'accepted') ? 'accepted'
        : proofs.some((operation) => operation.status === 'pending') ? 'pending' : null,
      refused: last?.status === 'rejected' || last?.status === 'conflict' ? (last.result?.message ?? '') : null,
      pendingClaims: claims.filter((operation) => operation.status === 'pending').length,
      collection: collectionView(service.collection as CollectionRow | null | undefined, operations, service.id),
      claimRefused: lastClaim?.status === 'rejected' ? (lastClaim.result?.message ?? '') : null,
    }
  })
}
