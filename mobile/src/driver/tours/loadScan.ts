import type { LineView } from '@/depot/tours/types'
import type { Referentials } from '@/offline/transport'

import { custodyOf } from './custody'
import { reloadable } from './reload'

/** Ce que fait le scan d'un colis de la tournée : `load` et `transfer` écrivent le chargement, le reste se signale. */
export type LoadVerdict = 'load' | 'transfer' | 'stranded' | 'already' | 'notReady' | 'notReloadable'

interface Context {
  /** Le chargement est ouvert : ni départ écrit, ni tournée partie, ni retour seul. */
  open: boolean
  codes?: { ready?: string; loaded?: string }
  referentials: Referentials | null | undefined
}

/**
 * La tournée a changé de chauffeur : un colis du même camion se reprend d'un scan, même chargé ; un
 * colis resté chez le précédent ne se prend pas, le serveur le refuserait. Le reste, comme avant :
 * chargé, signalé ; tournée partie, ce qui peut remonter ; sinon, seul un colis prêt.
 */
export function loadVerdict(line: LineView, { open, codes, referentials }: Context): LoadVerdict {
  const custody = custodyOf(line)
  if (custody === 'stranded') return 'stranded'
  if (line.shown === codes?.loaded) return custody === 'transfer' && line.local?.kind !== 'pending' ? 'transfer' : 'already'
  if (!open) return reloadable(line, referentials) ? 'load' : 'notReloadable'
  return line.shown === codes?.ready ? 'load' : 'notReady'
}

interface Tour {
  status: string
  returnOnly?: boolean
  closing: boolean
  lines: Pick<LineView, 'local'>[]
}

/** Les colis du même camion restant à reprendre : le scan reste ouvert pour eux, tournée partie comprise. */
export function transferCount(tour: Tour, referentials: Referentials | null | undefined): number {
  const terminal = (referentials?.settings.returns as { terminalTourStatuses?: string[] } | undefined)?.terminalTourStatuses ?? []
  if (tour.returnOnly === true || tour.closing || terminal.includes(tour.status)) return 0
  return tour.lines.filter((line) => custodyOf(line) === 'transfer' && line.local?.kind !== 'pending').length
}
