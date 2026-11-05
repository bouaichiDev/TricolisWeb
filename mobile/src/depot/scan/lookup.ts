import type { ReceptionRepository } from '@/depot/receptions/repository'
import type { DepotReturnRepository } from '@/depot/returns/repository'
import type { StockRepository } from '@/depot/stock/repository'
import { prepareRules } from '@/depot/tours/prepareRules'
import type { TourRepository } from '@/depot/tours/repository'
import type { Referentials } from '@/offline/transport'

import type { DepotAccess } from '../access'
import type { ScanMatches } from './orient'

export interface ScanSources {
  stock: { repository: Pick<StockRepository, 'findLocation' | 'findPackages'> }
  receptions: { repository: Pick<ReceptionRepository, 'linesForCode'> }
  tours: { repository: Pick<TourRepository, 'linesForCode' | 'codes'> }
  depotReturns: { repository: Pick<DepotReturnRepository, 'list' | 'find'> }
  referentials: () => Promise<Referentials | null>
}

/** Une source en panne (base occupée) n'empêche pas de lire les autres ; ce qu'elle aurait dit manque, sans être inventé. */
async function attempt<T>(read: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await read()
  } catch {
    return fallback
  }
}

/**
 * Ce que l'appareil sait d'un code scanné, dans ce dépôt, en lecture seule. Ne lit que ce que l'agent peut ouvrir ;
 * les emplacements sont toujours lus : le flux les sert à tous, et ils ne disent rien d'un colis.
 */
export async function lookupCode(sources: ScanSources, depotId: string, code: string, access: DepotAccess): Promise<ScanMatches> {
  const none = <T>(allowed: boolean, read: () => Promise<T[]>) => (allowed ? attempt(read, []) : Promise.resolve([] as T[]))
  const [location, packages, receptions, tours, returns] = await Promise.all([
    attempt(() => sources.stock.repository.findLocation(depotId, code), null),
    none(access.stock, () => sources.stock.repository.findPackages(depotId, code)),
    none(access.receptions, async () => (await sources.receptions.repository.linesForCode(depotId, code)).map(({ reception, pkg }) => ({
      receptionId: reception.id, number: reception.displayNumber, open: reception.closedAt === null && !reception.closing, toCheck: pkg.presence === 'expected' && pkg.local?.kind !== 'pending',
    }))),
    none(access.prepare, async () => {
      const [lines, rules, codes] = await Promise.all([sources.tours.repository.linesForCode(depotId, code), sources.referentials().then(prepareRules), sources.tours.repository.codes()])
      return lines.map(({ tour, line }) => ({ tourId: tour.id, number: tour.number, frozen: !rules.known || rules.frozen.includes(line.shown), loaded: codes.loaded !== undefined && line.shown === codes.loaded }))
    }),
    none(access.returns, async () => (await sources.depotReturns.repository.list(depotId)).flatMap((view) => {
      const scan = sources.depotReturns.repository.find(view, code)
      return scan.kind === 'unknown' ? [] : [{ tourId: view.id, number: view.tourNumber, confirmable: scan.kind === 'ok' }]
    })),
  ])

  return { location, packages, receptions, tours, returns }
}
