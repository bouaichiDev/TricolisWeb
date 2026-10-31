import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox, type TargetOperation } from '@/offline/outbox'

import type { PackageRow, PackageView, StockLocationRow, StoreState } from './types'

export const STORE = 'package.store'

/** `IKEA 45879`, `ikea-45879` : on compare sans casse, espaces ni tirets. */
const normalize = (value: string | null | undefined) => (value ?? '').toLowerCase().replace(/[\s\-_/]/g, '')
const scope = (depotId: string) => `depot:${depotId}`

/**
 * Le stock d'un dépôt lu sur l'appareil (cache du périmètre), recouvert des
 * rangements de l'appareil : en attente, en conflit, ou acceptés mais pas
 * encore redescendus. Le cache n'est jamais modifié.
 */
export class StockRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async search(depotId: string, query = '', limit = 50): Promise<PackageRow[]> {
    const needle = normalize(query)
    return (await this.cache.inScope<PackageRow>('package', scope(depotId)))
      .filter((pkg) => needle === '' || [pkg.barcode, pkg.reference, pkg.order.number, pkg.order.customer.name, pkg.order.customer.code, pkg.reception?.displayNumber]
        .some((field) => normalize(field).includes(needle)))
      .sort((a, b) => (a.barcode ?? '').localeCompare(b.barcode ?? ''))
      .slice(0, limit)
  }

  /**
   * Les colis du dépôt qui portent le code scanné : aucun, un, ou plusieurs
   * (code en double) — l'écran ne choisit jamais au hasard.
   */
  async findPackages(depotId: string, code: string): Promise<PackageView[]> {
    const wanted = code.trim().toLowerCase()
    const found = (await this.cache.inScope<PackageRow>('package', scope(depotId))).filter((pkg) => wanted !== '' && pkg.barcode?.toLowerCase() === wanted)
    return Promise.all(found.map((pkg) => this.view(pkg)))
  }

  /** L'emplacement scanné (code-barres ou code), s'il est de ce dépôt et ouvert. */
  async findLocation(depotId: string, code: string): Promise<StockLocationRow | null> {
    const wanted = code.trim().toLowerCase()
    return (await this.cache.inScope<StockLocationRow>('stock_location', scope(depotId)))
      .find((location) => wanted !== '' && (location.barcode?.toLowerCase() === wanted || location.code.toLowerCase() === wanted)) ?? null
  }

  async detail(id: string): Promise<PackageView | null> {
    const row = await this.cache.get<PackageRow>('package', id)
    return row === null ? null : this.view(row)
  }

  private async view(row: PackageRow): Promise<PackageView> {
    const stores = (await this.outbox.forTarget(undefined, { type: 'package', id: row.id }, ['pending', 'conflict', 'accepted'])).filter((operation) => operation.type === STORE)
    const pkg = stores.filter((operation) => operation.status === 'accepted').reduce(newer, row)
    const pending = stores.filter((operation) => operation.status === 'pending').at(-1)
    const conflict = stores.at(-1)?.status === 'conflict' ? stores.at(-1) : undefined
    let local: StoreState | null = null

    if (pending) local = { kind: 'pending', operationId: pending.operationId, locationId: String(pending.payload.locationId), locationCode: String(pending.payload.locationCode ?? '') }
    else if (conflict) {
      local = {
        kind: 'conflict', operationId: conflict.operationId, proposedCode: String(conflict.payload.locationCode ?? ''),
        server: (conflict.result?.current ?? {}) as Partial<PackageRow>, message: conflict.result?.message ?? null,
      }
    }

    return { ...pkg, local }
  }
}

/** Un rangement accepté plus récent que le cache (les colis n'ont pas de version : `updatedAt`). */
function newer(row: PackageRow, operation: TargetOperation): PackageRow {
  const data = operation.result?.data as Partial<PackageRow> | undefined
  return typeof data?.updatedAt === 'string' && data.updatedAt > (row.updatedAt ?? '') ? { ...row, ...data } : row
}
