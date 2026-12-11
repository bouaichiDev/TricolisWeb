import type { TargetOperation } from '@/offline/outbox'

/** L'opération de fin de préparation d'une tournée (écart 9). */
export const FINISH = 'tour.preparation.finish'

/** Un quai actif du dépôt (`depotDocks`), proposé à la fin de préparation. */
export interface DepotDock {
  id: string
  depotId: string
  code: string
  name: string
}

/** Ce que le serveur dit de la fin de préparation (`TourRows::tour`, `preparation`). */
export interface PreparationEnd {
  finishedAt: string | null
  remaining: number
  dock: { id: string; code: string; name: string } | null
}

/** Une fin de préparation encore sur l'appareil (pas encore acceptée), avec le quai choisi. */
export function pendingFinish(operations: readonly TargetOperation[]): { dockId: string | null } | null {
  const last = operations.filter((operation) => operation.type === FINISH && operation.status === 'pending').at(-1)
  return last ? { dockId: typeof last.payload.dockId === 'string' ? last.payload.dockId : null } : null
}

/** La fin de préparation servie, si la ligne en porte une valide. */
export function preparationEnd(value: unknown): PreparationEnd | null {
  const end = value as Partial<PreparationEnd> | null | undefined
  if (end === null || end === undefined || typeof end.remaining !== 'number') return null
  return { finishedAt: end.finishedAt ?? null, remaining: end.remaining, dock: end.dock ?? null }
}
