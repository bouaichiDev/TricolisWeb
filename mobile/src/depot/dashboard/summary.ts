import type { Progress } from '@/depot/receptions/types'
import type { LineGroup, ReturnLineView, ReturnProgress } from '@/depot/returns/types'
import type { TourProgress } from '@/depot/tours/types'

export type AnomalyKind = 'receptions' | 'exceptions' | 'tours' | 'returns'

export interface DepotSummary {
  /** `null` : pas lu (pas le droit, ou panne) : le tableau de bord n'affiche rien plutôt qu'un zéro inventé. */
  receptions: { open: number; toCheck: number } | null
  tours: { toPrepare: number; remaining: number } | null
  returns: { toHandle: number; toConfirm: number } | null
  /** Seulement ce qui en a : un domaine sans anomalie n'a pas de ligne. */
  anomalies: { kind: AnomalyKind; count: number }[]
}

interface Sources {
  /** `exceptions` : colis inconnus signalés encore ouverts (servis ou en attente d'envoi). */
  receptions: readonly { closedAt: string | null; progress: Progress; exceptions?: number }[] | null
  tours: readonly { progress: TourProgress }[] | null
  returns: readonly { groups: Record<LineGroup, ReturnLineView[]>; progress: ReturnProgress }[] | null
}

const sum = <T>(items: readonly T[], count: (item: T) => number) => items.reduce((total, item) => total + count(item), 0)

/** Les compteurs du tableau de bord, calculés à partir des listes déjà lues sur l'appareil. */
export function summarize({ receptions, tours, returns }: Sources): DepotSummary {
  const open = receptions?.filter((reception) => reception.closedAt === null) ?? null
  const left = (progress: TourProgress) => progress.total - progress.ready - progress.anomalies
  const toConfirm = (entry: NonNullable<Sources['returns']>[number]) => entry.groups.toConfirm.filter((line) => line.local?.kind !== 'pending').length
  const anomalies: DepotSummary['anomalies'] = [
    { kind: 'receptions' as const, count: open === null ? 0 : sum(open, ({ progress }) => progress.missing + progress.damaged) },
    { kind: 'exceptions' as const, count: receptions === null ? 0 : sum(receptions, ({ exceptions }) => exceptions ?? 0) },
    { kind: 'tours' as const, count: tours === null ? 0 : sum(tours, ({ progress }) => progress.anomalies) },
    { kind: 'returns' as const, count: returns === null ? 0 : sum(returns, ({ progress }) => progress.discrepancies) },
  ].filter((entry) => entry.count > 0)

  return {
    receptions: open === null ? null : { open: open.length, toCheck: sum(open, ({ progress }) => progress.total - progress.received - progress.missing) },
    tours: tours === null ? null : { toPrepare: tours.filter(({ progress }) => left(progress) > 0).length, remaining: sum(tours, ({ progress }) => left(progress)) },
    returns: returns === null ? null : { toHandle: returns.filter((entry) => toConfirm(entry) > 0).length, toConfirm: sum(returns, toConfirm) },
    anomalies,
  }
}
