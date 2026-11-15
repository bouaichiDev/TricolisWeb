import { matchesCode } from '@/offline/codes'
import { hasDeparted, returnCodes } from '@/driver/returns/inventory'
import type { Referentials } from '@/offline/transport'

import type { CloseBlock, CloseReport, DepotReturnCodes, Discrepancy, ReturnLineRow, ReturnLineView, ReturnProgress, ReturnScan, ReturnView } from './types'

const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

/** Les codes du retour lus dans les référentiels en cache ; absents (référentiel ancien), rien ne se confirme. */
export function depotReturnCodes(referentials: Referentials | null): DepotReturnCodes {
  return returnCodes(referentials)
}

/** Confirmé par le serveur : confirmation reçue, ou colis déjà « retourné ». */
export const isConfirmed = (line: ReturnLineRow, codes: DepotReturnCodes) =>
  line.confirmedAt !== null || (codes.known && line.status === codes.returned)

/** Attendu en retour et pas encore confirmé par le serveur : dans le camion, ou déchargé à confirmer. */
export const expectedBack = (line: ReturnLineRow, codes: DepotReturnCodes) =>
  codes.known && !isConfirmed(line, codes) && [...codes.returnable, codes.unloaded].includes(line.status)

/** Se confirme : attendu en retour, sans confirmation déjà en attente. */
export const confirmable = (line: ReturnLineView, codes: DepotReturnCodes) => expectedBack(line, codes) && line.local?.kind !== 'pending'

/** Se confirme dans ce retour : à rapprocher, ou clôturé et ce colis non retrouvé à la clôture. */
export const canConfirm = (line: ReturnLineView, view: Pick<ReturnView, 'codes' | 'step'>) =>
  confirmable(line, view.codes) && (view.step === 'open' || (view.step === 'closed' && line.missing === true))

/**
 * Une ligne de nouveau dans le camion (re-préparée, rechargée) repart vide : le
 * serveur sert encore le scan et la confirmation du cycle précédent, qui ne
 * comptent plus (ils seront remplacés au prochain scan).
 */
export const currentCycle = <T extends ReturnLineRow>(line: T, codes: DepotReturnCodes): T => (codes.returnable.includes(line.status)
  ? { ...line, unloadCondition: null, unloadReason: null, unloadedAt: null, confirmedAt: null, confirmCondition: null, confirmReason: null, locationCode: null }
  : line)

/** Les écarts d'une ligne confirmée : état différent de celui du chauffeur, ou pas scanné par lui. */
export function discrepanciesOf(line: ReturnLineRow, confirmCondition = line.confirmCondition): Discrepancy[] {
  const found: Discrepancy[] = []
  if (line.unloadCondition !== null && confirmCondition !== null && line.unloadCondition !== confirmCondition) found.push('conditionMismatch')
  if (line.unloadedAt === null) found.push('notScanned')
  return found
}

export function progressOf(lines: ReturnLineView[]): ReturnProgress {
  return {
    expected: lines.length,
    unloaded: lines.filter((line) => line.unloadedAt !== null).length,
    confirmed: lines.filter((line) => line.group !== 'toConfirm').length,
    waiting: lines.filter((line) => line.local?.kind === 'pending').length,
    discrepancies: lines.filter((line) => line.group === 'discrepancies').length,
  }
}

/** Pourquoi le serveur refuserait la clôture : `closable` tranche, le reste dit seulement pourquoi. */
export function closeBlock(view: Pick<ReturnView, 'closable' | 'actualStartAt' | 'tourStatus' | 'codes'>): CloseBlock | null {
  if (view.closable === true) return null
  if (view.closable === undefined) return 'sync'
  return hasDeparted({ actualStartAt: view.actualStartAt, status: view.tourStatus }, view.codes) ? 'driverNotDone' : 'notDeparted'
}

/**
 * Ce que la clôture constatera, calculé sur l'appareil : les confirmations
 * en attente comptent (elles partent avant elle). Le serveur recalcule et
 * reste seul juge.
 */
export function closeReport(view: ReturnView): CloseReport {
  const pending = view.lineViews.filter((line) => line.local?.kind === 'pending')
  const pendingWith = (line: ReturnLineView) => (line.local?.kind === 'pending' ? discrepanciesOf(line, line.local.condition) : [])
  const has = (kind: 'conditionMismatch' | 'notScanned') => [
    ...view.lineViews.filter((line) => line.discrepancies.includes(kind)),
    ...pending.filter((line) => pendingWith(line).includes(kind)),
  ]
  const { codes } = view

  return {
    missing: view.lineViews.filter((line) => expectedBack(line, codes) && line.local?.kind !== 'pending'),
    conditionMismatch: has('conditionMismatch'),
    notScanned: has('notScanned'),
    waiting: pending.length,
    blocked: closeBlock(view),
  }
}

/** Ce qu'un code scanné désigne dans ce retour ; rien n'est écrit. */
export function findLine(view: ReturnView, code: string): ReturnScan {
  const found = code.trim() === '' ? [] : view.lineViews.filter((line) => matchesCode(line, code))
  if (found.length === 0) return { kind: 'unknown' }
  if (found.length > 1) return { kind: 'ambiguous' }

  const [line] = found
  if (isConfirmed(line, view.codes) || line.local?.kind === 'pending') return { kind: 'already', line }
  return canConfirm(line, view) ? { kind: 'ok', line } : { kind: 'notExpected', line }
}
