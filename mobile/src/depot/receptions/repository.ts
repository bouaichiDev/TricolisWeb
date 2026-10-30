import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { Outbox } from '@/offline/outbox'

import { overlay, progress } from './overlay'
import type { PackageView, ReceptionPackageRow, ReceptionRow, ReceptionView } from './types'

/** `IKEA-45879`, `ikea 45879`, `45879` : on compare sans casse, espaces ni tirets. */
const normalize = (value: string | null | undefined) => (value ?? '').toLowerCase().replace(/[\s\-_/]/g, '')

/**
 * Lecture des réceptions du cache, recouvertes par les opérations de
 * l'appareil. Tout est lu sur l'appareil : l'écran marche hors ligne.
 */
export class ReceptionRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  /** Les réceptions d'un dépôt, ouvertes d'abord, puis par date attendue. */
  async list(depotId: string, search = ''): Promise<(ReceptionRow & { progress: ReturnType<typeof progress> })[]> {
    const needle = normalize(search)
    const receptions = (await this.cache.list<ReceptionRow>('reception'))
      .filter((reception) => reception.depotId === depotId)
      .filter((reception) => needle === '' || [reception.displayNumber, reception.externalNumber, reception.customer.name, reception.customer.code]
        .some((field) => normalize(field).includes(needle)))
      .sort((a, b) => Number(a.closedAt !== null) - Number(b.closedAt !== null) || (a.expectedAt ?? '').localeCompare(b.expectedAt ?? ''))

    return Promise.all(receptions.map(async (reception) => ({ ...reception, progress: progress(await this.packages(reception.id)) })))
  }

  async detail(id: string): Promise<ReceptionView | null> {
    const reception = await this.cache.get<ReceptionRow>('reception', id)
    if (reception === null) return null

    const packages = await this.packages(id)
    const pending = await this.outbox.forTarget(undefined, { type: 'reception', id }, ['pending'])

    return { ...reception, packages, progress: progress(packages), pendingOperations: pending.map((operation) => operation.operationId) }
  }

  /** Le colis scanné dans cette réception, ou `null` : il n'en fait pas partie. */
  findByBarcode(reception: ReceptionView, code: string): PackageView | null {
    const wanted = code.trim().toLowerCase()
    return wanted === '' ? null : reception.packages.find((pkg) => pkg.barcode?.toLowerCase() === wanted) ?? null
  }

  private async packages(receptionId: string): Promise<PackageView[]> {
    const rows = await this.cache.list<ReceptionPackageRow>('reception_package', receptionId)
    const operations = await this.outbox.forTarget(undefined, { type: 'reception', id: receptionId }, ['pending', 'conflict'])
    return overlay(rows, operations)
  }
}
