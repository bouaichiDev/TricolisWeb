import type { TargetOperation } from '@/offline/outbox'

import { refusalText } from '../refusal'

import { currentCycle, discrepanciesOf, expectedBack, isConfirmed, progressOf } from './reconcile'
import type { ConfirmState, DepotReturnCodes, LineGroup, ReturnLineRow, ReturnLineView, ReturnStep, ReturnView, TourReturnRow } from './types'

export const CONFIRM = 'depot.return.confirm'
export const CLOSE = 'depot.return.close'

const refused = (operation: TargetOperation | undefined) => operation?.status === 'rejected' || operation?.status === 'conflict'
const targets = (operation: TargetOperation, line: ReturnLineRow) => operation.payload.servicePackageId === line.servicePackageId

const after = (one: string | null, other: string | null) => one !== null && (other === null || Date.parse(one) > Date.parse(other))

/**
 * La ligne telle que la rend une confirmation acceptée, plus récente que celle
 * du cache. Le cache peut aussi être en avance sur cette réponse : un scan fait
 * après elle, ou le retour d'une version plus récente (clôture), c'est un nouveau
 * cycle, et la réponse ne compte plus.
 */
function answered<T extends ReturnLineRow>(row: T, accepted: TargetOperation[], version: number | null): T {
  for (const operation of [...accepted].reverse()) {
    const data = operation.result?.data as Partial<TourReturnRow> | undefined
    const line = Array.isArray(data?.lines) ? data.lines.find((entry) => entry.servicePackageId === row.servicePackageId) : undefined
    if (!line?.confirmedAt || !after(line.confirmedAt, row.confirmedAt) || after(row.unloadedAt, line.confirmedAt) || (version ?? 0) > (data?.version ?? 0)) continue
    return { ...row, ...line }
  }
  return row
}

function confirmState(mine: TargetOperation[]): ConfirmState | null {
  const pending = mine.filter((operation) => operation.status === 'pending').at(-1)
  const last = mine.at(-1)
  if (pending) {
    const { condition, reason, locationCode } = pending.payload as { condition: string; reason: string | null; locationCode: string | null }
    return { kind: 'pending', operationId: pending.operationId, condition, reason: reason ?? null, locationCode: locationCode ?? null }
  }
  return refused(last) ? { kind: 'refused', operationId: last!.operationId, message: refusalText(last!.result) } : null
}

/**
 * Les colis du retour recouverts des confirmations de l'appareil : une
 * confirmation en attente reste « à confirmer », marquée « en attente
 * d'envoi » — jamais montrée confirmée ; une confirmation refusée laisse
 * l'état du serveur et son message. Le cache n'est jamais modifié.
 */
export function overlayLines(rows: ReturnLineRow[], operations: TargetOperation[], codes: DepotReturnCodes, version: number | null = null): ReturnLineView[] {
  const confirms = operations.filter((operation) => operation.type === CONFIRM)

  return rows.map((row) => {
    const mine = confirms.filter((operation) => targets(operation, row))
    const line = currentCycle(answered(row, mine.filter((operation) => operation.status === 'accepted'), version), codes)
    const confirmed = isConfirmed(line, codes)
    const discrepancies = confirmed ? discrepanciesOf(line) : []
    const group: LineGroup = !confirmed ? 'toConfirm' : discrepancies.length > 0 ? 'discrepancies' : 'confirmed'
    const local = confirmState(mine)

    return { ...line, local: confirmed && local?.kind === 'refused' ? null : local, group, discrepancies }
  })
}

/**
 * Où en est le retour : la clôture servie ou accusée l'emporte, puis la
 * clôture en attente d'envoi ; une clôture refusée laisse le retour ouvert,
 * avec le message du serveur.
 */
export function returnStep(row: TourReturnRow, operations: TargetOperation[]): { step: ReturnStep; closeRefused: string | null } {
  const closes = operations.filter((operation) => operation.type === CLOSE)
  const accepted = closes.filter((operation) => operation.status === 'accepted')
    .some((operation) => Boolean((operation.result?.data as Partial<TourReturnRow> | undefined)?.reconciledAt))
  const last = closes.at(-1)

  const step: ReturnStep = row.reconciledAt || accepted ? 'closed' : closes.some((operation) => operation.status === 'pending') ? 'closing' : 'open'
  return { step, closeRefused: step === 'open' && refused(last) ? (refusalText(last!.result) ?? '') : null }
}

/** Le retour vu du dépôt : ses colis recouverts, rangés par groupe, sa progression et son étape. */
export function returnView(row: TourReturnRow, depotId: string, operations: TargetOperation[], codes: DepotReturnCodes): ReturnView {
  const lineViews = overlayLines(row.lines ?? [], operations, codes, row.version)
  const groups: Record<LineGroup, ReturnLineView[]> = { toConfirm: [], confirmed: [], discrepancies: [] }
  for (const line of lineViews) groups[line.group].push(line)

  const step = returnStep(row, operations)
  const closedWithMissing = step.step === 'closed' && lineViews.some((line) => line.missing === true && expectedBack(line, codes))

  return { ...row, depotId, codes, lineViews, groups, progress: progressOf(lineViews), ...step, closedWithMissing }
}
