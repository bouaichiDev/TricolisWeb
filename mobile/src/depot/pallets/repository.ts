import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import type { PackageRow, StockLocationRow } from '../stock/types'

import { localPallet, overlayPallet, pendingPalletOf } from './overlay'
import { PALLET_CREATE, PALLET_TYPES, type PalletRow, type PalletView } from './types'

const scope = (depotId: string) => `depot:${depotId}`
const same = (a: string | null | undefined, b: string) => (a ?? '').trim().toLowerCase() === b.trim().toLowerCase() && b.trim() !== ''

/**
 * Les palettes du dépôt lues sur l'appareil : celles du serveur et celles créées hors ligne, recouvertes des gestes
 * en attente ; leurs colis, lus dans le stock servi.
 */
export class PalletRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async list(depotId: string): Promise<PalletView[]> {
    const operations = await this.outbox.ofTypes(undefined, PALLET_TYPES, ['pending', 'rejected', 'conflict'])
    const served = await this.cache.inScope<PalletRow>('pallet', scope(depotId))
    const known = new Set(served.map((row) => row.id))
    const created = operations.filter((entry) => entry.type === PALLET_CREATE && entry.status === 'pending' && entry.payload.depotId === depotId && !known.has(String(entry.payload.palletId)))
    const codes = new Map((await this.cache.inScope<StockLocationRow>('stock_location', scope(depotId))).map((location) => [location.id, location.code]))

    return [...served, ...created.map(localPallet)]
      .map((row) => overlayPallet(row, operations, codes))
      .filter((view): view is PalletView => view !== null)
      .sort((a, b) => a.reference.localeCompare(b.reference))
  }

  async detail(depotId: string, id: string): Promise<PalletView | null> {
    return (await this.list(depotId)).find((pallet) => pallet.id === id) ?? null
  }

  /** Une palette du dépôt par sa référence (scan de son étiquette). */
  async findByReference(depotId: string, code: string): Promise<PalletView | null> {
    return (await this.list(depotId)).find((pallet) => same(pallet.reference, code)) ?? null
  }

  /** Les colis portés, tels que le stock les sert (un colis pas encore servi n'a que sa clé). */
  async packages(depotId: string, pallet: PalletView): Promise<(PackageRow | { id: string })[]> {
    const rows = new Map((await this.cache.inScope<PackageRow>('package', scope(depotId))).map((row) => [row.id, row]))
    return pallet.packageIds.map((id) => rows.get(id) ?? { id })
  }

  /** La palette où un colis est (ou va, si un geste attend) : pour le dire avant de le déplacer. */
  async palletOf(depotId: string, packageId: string): Promise<PalletView | null> {
    const pending = pendingPalletOf(await this.outbox.ofTypes(undefined, PALLET_TYPES, ['pending']), packageId)
    const pallets = await this.list(depotId)
    return pallets.find((pallet) => (pending === null ? pallet.packageIds.includes(packageId) : pallet.id === pending)) ?? null
  }
}
