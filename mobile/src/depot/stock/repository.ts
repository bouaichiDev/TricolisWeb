import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { aliasesOf, matchesCode, pendingAliases } from '@/offline/codes'
import { Outbox, type TargetOperation } from '@/offline/outbox'

import { LocationRepository } from '../locations/repository'
import { refusalText } from '../refusal'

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

  constructor(private readonly db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  /** Recherche, résultats recouverts comme la fiche (rangement en attente ou accepté). */
  async search(depotId: string, query = '', limit = 50): Promise<PackageView[]> {
    const needle = normalize(query)
    const found = (await this.cache.inScope<PackageRow>('package', scope(depotId)))
      .filter((pkg) => needle === '' || [pkg.barcode, pkg.reference, pkg.order.number, pkg.order.customer.name, pkg.order.customer.code, pkg.reception?.displayNumber]
        .some((field) => normalize(field).includes(needle)))
      .sort((a, b) => (a.barcode ?? '').localeCompare(b.barcode ?? ''))
      .slice(0, limit)
    return Promise.all(found.map((pkg) => this.view(pkg)))
  }

  /**
   * Les colis du dépôt qui portent le code scanné : aucun, un, ou plusieurs
   * (code en double) — l'écran ne choisit jamais au hasard.
   */
  async findPackages(depotId: string, code: string): Promise<PackageView[]> {
    const wanted = code.trim().toLowerCase()
    const changes = await pendingAliases(this.db)
    const found = (await this.cache.inScope<PackageRow>('package', scope(depotId))).map((pkg) => ({ ...pkg, aliases: aliasesOf(pkg.aliases, changes.get(pkg.id)) }))
      .filter((pkg) => matchesCode(pkg, wanted))
    return Promise.all(found.map((pkg) => this.view(pkg)))
  }

  /** L'emplacement scanné, s'il est de ce dépôt et ouvert : par code-barres d'abord, puis par code. */
  async findLocation(depotId: string, code: string): Promise<StockLocationRow | null> {
    const wanted = code.trim().toLowerCase()
    if (wanted === '') return null
    return new LocationRepository(this.db).find(depotId, code)
  }

  /** Parmi ces colis, ceux qui ont un emplacement : servi par le serveur, ou rangement en attente sur l'appareil. */
  async located(depotId: string, ids: readonly string[]): Promise<Set<string>> {
    const wanted = new Set(ids)
    const rows = (await this.cache.inScope<PackageRow>('package', scope(depotId))).filter((row) => wanted.has(row.id))
    const views = await Promise.all(rows.filter((row) => row.locationId === null).map((row) => this.view(row)))
    return new Set([...rows.filter((row) => row.locationId !== null).map((row) => row.id), ...views.filter((view) => view.local?.kind === 'pending').map((view) => view.id)])
  }

  /** `depotId` : la copie de ce dépôt, jamais celle, peut-être périmée, d'un autre. */
  async detail(id: string, depotId?: string): Promise<PackageView | null> {
    const row = await this.cache.get<PackageRow>('package', id, depotId === undefined ? 'depot:%' : scope(depotId))
    return row === null ? null : this.view(row)
  }

  private async view(served: PackageRow): Promise<PackageView> {
    const row = { ...served, aliases: aliasesOf(served.aliases, (await pendingAliases(this.db)).get(served.id)) }
    const stores = (await this.outbox.forTarget(undefined, { type: 'package', id: row.id }, ['pending', 'conflict', 'rejected', 'accepted'])).filter((operation) => operation.type === STORE)
    const pkg = stores.filter((operation) => operation.status === 'accepted').reduce(newer, row)
    const pending = stores.filter((operation) => operation.status === 'pending').at(-1)
    // Le dernier conflit, et le dernier choix de l'agent rejeté parce qu'il en dépendait.
    const conflictAt = stores.findLastIndex((operation) => operation.status === 'conflict')
    const conflict = conflictAt >= 0 && !stores.slice(conflictAt + 1).some((operation) => operation.status !== 'rejected') ? stores[conflictAt] : undefined
    const latest = stores.slice(conflictAt + 1).filter((operation) => operation.result?.code === 'dependency_failed').at(-1) ?? conflict
    let local: StoreState | null = null

    if (pending) local = { kind: 'pending', operationId: pending.operationId, locationId: String(pending.payload.locationId), locationCode: String(pending.payload.locationCode ?? '') }
    else if (conflict) {
      local = {
        kind: 'conflict', operationId: conflict.operationId, proposedCode: String(latest?.payload.locationCode ?? ''),
        server: (conflict.result?.current ?? {}) as Partial<PackageRow>, message: conflict.result?.message ?? null,
      }
    } else if (stores.at(-1)?.status === 'rejected' && stores.at(-1)?.result?.code !== 'dependency_failed') {
      const rejected = stores.at(-1)!
      local = { kind: 'rejected', operationId: rejected.operationId, proposedCode: String(rejected.payload.locationCode ?? ''), message: refusalText(rejected.result) }
    }

    return { ...pkg, local }
  }
}

/** Un rangement accepté plus récent que le cache (les colis n'ont pas de version : `updatedAt`). */
function newer(row: PackageRow, operation: TargetOperation): PackageRow {
  const data = operation.result?.data as Partial<PackageRow> | undefined
  return typeof data?.updatedAt === 'string' && data.updatedAt > (row.updatedAt ?? '') ? { ...row, ...data } : row
}
