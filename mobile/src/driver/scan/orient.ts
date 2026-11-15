import type { LineView } from '@/depot/tours/types'
import { matchesCode } from '@/offline/codes'
import type { Referentials } from '@/offline/transport'

import type { RestitutionLine, RestitutionScan } from '../restitution/types'
import { returnCodes } from '../returns/inventory'
import { custodyOf } from '../tours/custody'
import { tourPhase } from '../tours/overview'
import { reloadable } from '../tours/reload'
import type { DriverTourView } from '../tours/repository'

/** Ce qu'est un code lu, et le geste auquel il mène. Rien n'est écrit ici : l'écran y conduit, la commande reste celle du geste. */
export type ScanTarget =
  | { kind: 'load'; tour: DriverTourView; line: LineView; transfer: boolean }
  | { kind: 'deliver'; tour: DriverTourView; line: LineView; stopId: string; sequence: number | null }
  | { kind: 'unload'; tour: DriverTourView; line: LineView }
  | { kind: 'loaded' | 'notReady' | 'stranded' | 'settled'; tour: DriverTourView; line: LineView }
  | { kind: 'restitution' | 'restitutionDone'; line: RestitutionLine }
  | { kind: 'ambiguous'; tours: string[] }
  | { kind: 'unknown' }

type LineTarget = Extract<ScanTarget, { tour: DriverTourView }>

export interface ScanSources {
  tours: readonly DriverTourView[]
  /** Ce que la restitution dit de ce code ; `null` si elle ne se lit pas. */
  restitution: RestitutionScan | null
  referentials: Referentials | null
}

const same = (barcode: string | null, code: string) => (barcode ?? '').trim().toLowerCase() === code

function targetOf(tour: DriverTourView, line: LineView, referentials: Referentials | null): LineTarget {
  const codes = returnCodes(referentials)
  const phase = tourPhase(tour, referentials)
  const custody = custodyOf(line)
  const gone = line.shown === codes.delivered || line.shown === codes.unloaded || line.shown === codes.returned
  const usable = phase !== 'returnOnly' && phase !== 'finished' && !tour.closing

  if (custody === 'stranded') return { kind: 'stranded', tour, line }
  if (gone) return { kind: 'settled', tour, line }
  if (custody === 'transfer' && usable && line.local?.kind !== 'pending') return { kind: 'load', tour, line, transfer: true }
  if (phase === 'toLoad' && !tour.closing) {
    if (line.shown === codes.loaded) return { kind: 'loaded', tour, line }
    return (referentials?.settings.loading as { ready?: string } | undefined)?.ready === line.shown ? { kind: 'load', tour, line, transfer: false } : { kind: 'notReady', tour, line }
  }
  if (line.shown === codes.loaded && usable && line.replanned !== true && line.stop.id !== null) return { kind: 'deliver', tour, line, stopId: line.stop.id, sequence: line.stop.sequence }
  if (codes.returnable.includes(line.shown)) return { kind: 'unload', tour, line }
  return usable && reloadable(line, referentials) ? { kind: 'load', tour, line, transfer: false } : { kind: 'notReady', tour, line }
}

/**
 * Oriente un code lu : un colis d'une tournée vers son geste selon l'état de la tournée, sinon vers
 * la restitution. Une tournée où il reste un geste passe devant celle où le colis est soldé ;
 * entre deux qui en demandent un, on ne choisit pas à la place du chauffeur.
 */
export function orientScan(code: string, { tours, restitution, referentials }: ScanSources): ScanTarget {
  const wanted = code.trim().toLowerCase()
  if (wanted === '') return { kind: 'unknown' }
  const matches = tours.flatMap((tour) => tour.lines.filter((line) => matchesCode(line.package, wanted)).map((line) => ({ tour, line })))
  if (matches.length > 0) {
    const targets = matches.map(({ tour, line }) => targetOf(tour, line, referentials))
    const open = targets.filter((target) => target.kind !== 'settled')
    if (open.length > 1) return { kind: 'ambiguous', tours: [...new Set(open.map((target) => target.tour.number))] }
    return open[0] ?? targets[0]
  }
  if (restitution?.kind === 'ok') return { kind: 'restitution', line: restitution.line }
  if (restitution?.kind === 'already') return { kind: 'restitutionDone', line: restitution.line }
  return restitution?.kind === 'ambiguous' ? { kind: 'ambiguous', tours: [] } : { kind: 'unknown' }
}

/** L'écran du geste auquel un code mène ; `null` : aucun geste à faire ici. */
export function scanRoute(target: ScanTarget): string | null {
  switch (target.kind) {
    case 'load': case 'loaded': case 'notReady': return `/driver/tours/${target.tour.id}`
    case 'deliver': return `/driver/stop/${target.stopId}?tour=${target.tour.id}`
    case 'unload': return `/driver/truck/${target.tour.id}`
    case 'restitution': case 'restitutionDone': return '/driver/restitution'
    default: return null
  }
}
