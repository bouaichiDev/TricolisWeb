import { EntityCache } from '@/offline/cache'
import { matchesCode } from '@/offline/codes'
import type { Db } from '@/offline/db'
import { newUlid } from '@/offline/ids'
import { Outbox } from '@/offline/outbox'

import type { EntryMode } from '../entryMode'
import type { PackageRow } from '../stock/types'

import { localTransfer, overlayTransfer } from './overlay'
import {
  TRANSFER_CANCEL, TRANSFER_CREATE, TRANSFER_LOAD, TRANSFER_PACKAGE, TRANSFER_SHIP, TRANSFER_TYPES,
  type TransferDepot, type TransferLine, type TransferRow, type TransferView,
} from './types'

const scope = (depotId: string) => `depot:${depotId}`

/**
 * Les transferts du dépôt lus sur l'appareil (au départ et à l'arrivée), créés et préparés hors ligne : chaque geste
 * dépend du précédent du même transfert, l'ordre est gardé jusqu'au serveur.
 */
export class TransferRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async list(depotId: string): Promise<TransferView[]> {
    const operations = await this.outbox.ofTypes(undefined, TRANSFER_TYPES, ['pending', 'rejected', 'conflict'])
    const served = await this.cache.inScope<TransferRow>('depot_transfer', scope(depotId))
    const known = new Set(served.map((row) => row.id))
    const names = new Map((await this.destinations(depotId)).map((depot) => [depot.id, depot.name]))
    const created = operations.filter((entry) => entry.type === TRANSFER_CREATE && entry.status === 'pending' && entry.payload.depotId === depotId && !known.has(String(entry.payload.transferId)))
    const packages = new Map((await this.cache.inScope<PackageRow>('package', scope(depotId))).map((row) => [row.id, row]))
    const info = (id: string) => {
      const row = packages.get(id)
      return row ? { barcode: row.barcode ?? null, aliases: Array.isArray(row.aliases) ? row.aliases.map(String) : [], locationCode: row.locationCode ?? null } : undefined
    }

    return [...served, ...created.map((operation) => localTransfer(operation, names))]
      .map((row) => overlayTransfer(row, operations, info))
      .sort((a, b) => Number(a.status !== 'preparing') - Number(b.status !== 'preparing') || b.reference.localeCompare(a.reference))
  }

  async detail(depotId: string, id: string): Promise<TransferView | null> {
    return (await this.list(depotId)).find((transfer) => transfer.id === id) ?? null
  }

  /** Les autres dépôts actifs de l'organisation, servis pour choisir l'arrivée hors ligne. */
  destinations(depotId: string): Promise<TransferDepot[]> {
    return this.cache.inScope<TransferDepot>('transfer_depot', scope(depotId))
  }

  /** Une ligne du transfert par son code (référence ou code associé). */
  lineOf(transfer: TransferView, code: string): TransferLine | null {
    return transfer.lines.find((line) => matchesCode(line, code)) ?? null
  }

  async create(depotId: string, toDepotId: string, transport: string | null): Promise<string> {
    const transferId = newUlid()
    await this.outbox.enqueue(undefined, { type: TRANSFER_CREATE, target: { type: 'depot_transfer', id: transferId }, payload: { transferId, depotId, toDepotId, transport: transport?.trim() || null } })
    return transferId
  }

  content(transfer: TransferView, packageId: string, present: boolean): Promise<string> {
    return this.chain(transfer, TRANSFER_PACKAGE, { packageId, present })
  }

  load(transfer: TransferView, packageId: string, entryMode?: EntryMode): Promise<string> {
    return this.chain(transfer, TRANSFER_LOAD, { packageId, ...(entryMode ? { entryMode } : {}) })
  }

  ship(transfer: TransferView, transport: string | null): Promise<string> {
    return this.chain(transfer, TRANSFER_SHIP, { transport: transport?.trim() || null })
  }

  cancel(transfer: TransferView, reason: string): Promise<string> {
    return this.chain(transfer, TRANSFER_CANCEL, { reason: reason.trim() })
  }

  async dismiss(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }

  private chain(transfer: TransferView, type: string, payload: Record<string, unknown>): Promise<string> {
    const target = { type: 'depot_transfer', id: transfer.id }
    return this.db.transaction(async (tx) => {
      const previous = (await this.outbox.forTarget(tx, target, ['pending'])).at(-1)
      return this.outbox.enqueue(tx, { type, target, dependsOn: previous ? [previous.operationId] : [], payload: { transferId: transfer.id, depotId: transfer.fromDepotId, ...payload } })
    })
  }
}
