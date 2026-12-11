import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { newUlid } from '@/offline/ids'
import { Outbox, type TargetOperation } from '@/offline/outbox'

import type { EntryMode } from '../entryMode'

import { type DeviceScan, type ExpectedPackage, inventoryProgress, type InventoryProgress } from './progress'

export const INVENTORY_OPEN = 'inventory.open'
export const INVENTORY_SCAN = 'inventory.scan'
export const INVENTORY_SUBMIT = 'inventory.submit'
const TYPES = [INVENTORY_OPEN, INVENTORY_SCAN, INVENTORY_SUBMIT]

export type InventoryScope = 'depot' | 'zone' | 'location'

/** Une session telle que le serveur la sert (`InventoryRows::row`). */
export interface InventoryRow {
  [key: string]: unknown
  id: string
  reference: string
  depotId: string
  scope: InventoryScope
  zoneCode: string | null
  locationId: string | null
  locationCode: string | null
  status: 'open' | 'submitted' | 'validated' | 'rejected'
  startedAt: string | null
  scanCount: number
  expected: ExpectedPackage[]
}

export interface InventoryView extends InventoryRow {
  /** Ouverte sur l'appareil : la liste attendue arrivera avec la synchronisation. */
  local: boolean
  scans: DeviceScan[]
  progress: InventoryProgress
  waiting: number
  problem: { operationId: string; message: string | null } | null
}

const scope = (depotId: string) => `depot:${depotId}`
export const inventoryReference = (id: string) => `INV-${id.slice(-8).toUpperCase()}`

/**
 * Les inventaires du dépôt sur l'appareil : sessions servies, ouvertes ici, et les scans de cet appareil (envoyés ou
 * non) qui donnent l'avancement. Un scan n'est jamais retiré ni corrigé : un doublon reste un doublon.
 */
export class InventoryRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async list(depotId: string): Promise<InventoryView[]> {
    const operations = await this.outbox.ofTypes(undefined, TYPES, ['pending', 'accepted', 'rejected', 'conflict'])
    const served = await this.cache.inScope<InventoryRow>('package_inventory', scope(depotId))
    const known = new Set(served.map((row) => row.id))
    const opened = operations.filter((entry) => entry.type === INVENTORY_OPEN && entry.status === 'pending' && entry.payload.depotId === depotId && !known.has(String(entry.payload.inventoryId)))
      .map((entry): InventoryRow => ({
        id: String(entry.payload.inventoryId), reference: inventoryReference(String(entry.payload.inventoryId)), depotId, scope: entry.payload.scope as InventoryScope,
        zoneCode: (entry.payload.zoneCode as string | null) ?? null, locationId: (entry.payload.locationId as string | null) ?? null, locationCode: null,
        status: 'open', startedAt: entry.occurredAt, scanCount: 0, expected: [],
      }))
    return [...served, ...opened].map((row) => this.view(row, operations, !known.has(row.id)))
  }

  async detail(depotId: string, id: string): Promise<InventoryView | null> {
    return (await this.list(depotId)).find((session) => session.id === id) ?? null
  }

  async open(depotId: string, kind: InventoryScope, zoneCode: string | null, locationId: string | null): Promise<string> {
    const inventoryId = newUlid()
    await this.outbox.enqueue(undefined, { type: INVENTORY_OPEN, target: { type: 'package_inventory', id: inventoryId }, payload: { inventoryId, depotId, scope: kind, zoneCode, locationId } })
    return inventoryId
  }

  scan(session: InventoryView, code: string, location: { id: string; code: string } | null, entryMode?: EntryMode): Promise<string> {
    return this.chain(session, INVENTORY_SCAN, { scanId: newUlid(), code: code.trim(), locationId: location?.id ?? null, locationCode: location?.code ?? null, ...(entryMode ? { entryMode } : {}) })
  }

  submit(session: InventoryView): Promise<string> {
    return this.chain(session, INVENTORY_SUBMIT, {})
  }

  async dismiss(operationId: string): Promise<void> {
    await this.outbox.resolve(undefined, operationId)
  }

  private view(row: InventoryRow, operations: readonly TargetOperation[], local: boolean): InventoryView {
    const mine = operations.filter((entry) => entry.payload.inventoryId === row.id)
    const scans = mine.filter((entry) => entry.type === INVENTORY_SCAN && (entry.status === 'pending' || entry.status === 'accepted')).map((entry): DeviceScan => ({
      scanId: String(entry.payload.scanId), code: String(entry.payload.code), locationId: (entry.payload.locationId as string | null) ?? null, locationCode: (entry.payload.locationCode as string | null) ?? null,
    }))
    const submitted = mine.some((entry) => entry.type === INVENTORY_SUBMIT && entry.status === 'pending')
    const refused = mine.filter((entry) => entry.status === 'rejected' || entry.status === 'conflict').at(-1)

    return {
      ...row, status: submitted ? 'submitted' : row.status, local, scans, progress: inventoryProgress(row.expected, scans),
      waiting: mine.filter((entry) => entry.status === 'pending').length,
      problem: refused ? { operationId: refused.operationId, message: refused.result?.message ?? null } : null,
    }
  }

  /**
   * Un scan ne dépend que de l'ouverture (un scan refusé n'entraîne pas les suivants) ; la soumission attend en plus
   * que chaque scan en attente soit passé, accepté ou non.
   */
  private chain(session: InventoryView, type: string, payload: Record<string, unknown>): Promise<string> {
    const target = { type: 'package_inventory', id: session.id }
    return this.db.transaction(async (tx) => {
      const pending = await this.outbox.forTarget(tx, target, ['pending'])
      const opening = pending.filter((entry) => entry.type === INVENTORY_OPEN).map((entry) => entry.operationId)
      const scans = type === INVENTORY_SUBMIT ? pending.filter((entry) => entry.type === INVENTORY_SCAN).map((entry) => entry.operationId) : []
      return this.outbox.enqueue(tx, { type, target, dependsOn: opening, waitsFor: scans, payload: { inventoryId: session.id, depotId: session.depotId, ...payload } })
    })
  }
}
