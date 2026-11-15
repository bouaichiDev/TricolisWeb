import { matchesCode } from '@/offline/codes'
import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox, type TargetOperation } from '@/offline/outbox'

import { returnCodes } from '../returns/inventory'

import { RESTITUTE, ofThisLoad } from './commands'
import type { RestitutionLine, RestitutionRow, RestitutionScan, RestitutionState, RestitutionView } from './types'

/** Le périmètre chauffeur seul : ce colis n'a de sens que dans son camion. */
const SCOPE = 'driver'
const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase()

function stateOf(row: RestitutionRow, operations: TargetOperation[]): RestitutionState | null {
  const last = operations.filter((operation) => operation.payload.servicePackageId === row.servicePackageId && ofThisLoad(operation, row)).at(-1)
  if (last === undefined) return null
  if (last.status === 'pending') return { kind: 'pending', operationId: last.operationId, condition: String(last.payload.condition), reason: (last.payload.reason as string | null) ?? null }
  if (last.status === 'accepted') return { kind: 'sent', operationId: last.operationId }
  return { kind: 'refused', operationId: last.operationId, message: last.result?.message ?? null }
}

/**
 * Les colis à restituer, lus sur l'appareil : l'instantané du serveur, recouvert
 * des restitutions de l'appareil. L'état du colis reste celui du serveur.
 */
export class RestitutionRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async view(): Promise<RestitutionView> {
    const rows = await this.cache.inScope<RestitutionRow>('truckRestitution', SCOPE)
    const operations = rows.length === 0 ? [] : await this.outbox.ofTypes(undefined, [RESTITUTE], ['pending', 'accepted', 'conflict', 'rejected'])
    const lines: RestitutionLine[] = rows
      .map((row) => ({ ...row, state: stateOf(row, operations) }))
      .sort((a, b) => (a.barcode ?? '').localeCompare(b.barcode ?? ''))
    return { codes: returnCodes(await this.cache.referential()), lines }
  }

  /** Le colis scanné (inconnu, en double, déjà restitué : signalé, rien écrit). */
  find(view: RestitutionView, code: string): RestitutionScan {
    const found = code.trim() === '' ? [] : view.lines.filter((line) => matchesCode(line, code))
    if (found.length === 0) return { kind: 'unknown' }
    if (found.length > 1) return { kind: 'ambiguous' }
    const [line] = found
    return line.state?.kind === 'pending' || line.state?.kind === 'sent' ? { kind: 'already', line } : { kind: 'ok', line }
  }
}
