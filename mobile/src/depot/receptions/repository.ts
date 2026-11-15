import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { aliasesOf, matchesCode, pendingAliases } from '@/offline/codes'
import { Outbox } from '@/offline/outbox'

import { CLOSE } from './commands'
import { exceptionsOf, type ReceptionExceptionRow } from './exceptions'
import { freshest, overlay, progress } from './overlay'
import type { PackageView, ReceptionPackageRow, ReceptionRow, ReceptionView } from './types'

/** L'espace Dépôt du cache (tous les dépôts servis). */
const DEPOTS = 'depot:%'

/** `IKEA-45879`, `ikea 45879`, `45879` : on compare sans casse, espaces ni tirets. */
const normalize = (value: string | null | undefined) => (value ?? '').toLowerCase().replace(/[\s\-_/]/g, '')

/**
 * Lecture des réceptions du cache, recouvertes par les opérations de
 * l'appareil. Tout est lu sur l'appareil : l'écran marche hors ligne.
 */
export class ReceptionRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  /** Les réceptions d'un dépôt, ouvertes d'abord, puis par date attendue ; `exceptions` : colis inconnus signalés encore ouverts. */
  async list(depotId: string, search = ''): Promise<(ReceptionRow & { progress: ReturnType<typeof progress>; exceptions: number })[]> {
    const needle = normalize(search)
    const receptions = (await this.cache.list<ReceptionRow>('reception', DEPOTS))
      .filter((reception) => reception.depotId === depotId)
      .filter((reception) => needle === '' || [reception.displayNumber, reception.externalNumber, reception.customer.name, reception.customer.code]
        .some((field) => normalize(field).includes(needle)))
      .sort((a, b) => Number(a.closedAt !== null) - Number(b.closedAt !== null) || (a.expectedAt ?? '').localeCompare(b.expectedAt ?? ''))

    return Promise.all(receptions.map(async (reception) => ({
      ...reception, progress: progress(await this.packages(reception.id)), exceptions: (await this.exceptions(reception.id)).length,
    })))
  }

  async detail(id: string): Promise<ReceptionView | null> {
    const cached = await this.cache.get<ReceptionRow>('reception', id, DEPOTS)
    if (cached === null) return null

    const packages = await this.packages(id)
    const operations = await this.outbox.forTarget(undefined, { type: 'reception', id }, ['pending', 'conflict', 'accepted'])
    const closes = operations.filter((operation) => operation.type === CLOSE)
    const reception = freshest(cached, closes.filter((operation) => operation.status === 'accepted'))
    const lastClose = closes.at(-1)

    return {
      ...reception, packages, progress: progress(packages),
      pendingOperations: operations.filter((operation) => operation.status === 'pending').map((operation) => operation.operationId),
      closing: closes.some((operation) => operation.status === 'pending'),
      closeConflict: lastClose?.status === 'conflict'
        ? { operationId: lastClose.operationId, server: (lastClose.result?.current ?? {}) as Partial<ReceptionRow>, message: lastClose.result?.message ?? null }
        : null,
      exceptions: await this.exceptions(id),
    }
  }

  /** Le colis scanné dans cette réception, ou `null` : il n'en fait pas partie. */
  findByBarcode(reception: ReceptionView, code: string): PackageView | null {
    const wanted = code.trim().toLowerCase()
    return wanted === '' ? null : reception.packages.find((pkg) => matchesCode(pkg, wanted)) ?? null
  }

  /** Les colis de ce code dans les réceptions du dépôt (scanner), recouverts comme ailleurs, avec leur réception. */
  async linesForCode(depotId: string, code: string): Promise<{ reception: ReceptionView; pkg: PackageView }[]> {
    const wanted = code.trim().toLowerCase()
    if (wanted === '') return []
    const changes = await pendingAliases(this.db)
    const rows = (await this.cache.list<ReceptionPackageRow>('reception_package', DEPOTS)).filter((pkg) => matchesCode({ ...pkg, aliases: aliasesOf(pkg.aliases, (typeof pkg.packageId === 'string' ? changes.get(pkg.packageId) : undefined)) }, wanted))
    const details = await Promise.all([...new Set(rows.map((row) => row.receptionId))].map((id) => this.detail(id)))

    return details.filter((reception): reception is ReceptionView => reception !== null && reception.depotId === depotId).flatMap((reception) => {
      const pkg = this.findByBarcode(reception, code)
      return pkg === null ? [] : [{ reception, pkg }]
    })
  }

  private async exceptions(receptionId: string) {
    const rows = (await this.cache.list<ReceptionExceptionRow>('reception_exception', DEPOTS)).filter((row) => row.receptionId === receptionId)
    return exceptionsOf(rows, await this.outbox.forTarget(undefined, { type: 'reception', id: receptionId }, ['pending']))
  }

  private async packages(receptionId: string): Promise<PackageView[]> {
    const changes = await pendingAliases(this.db)
    const rows = (await this.cache.list<ReceptionPackageRow>('reception_package', DEPOTS, receptionId))
      .map((row) => ({ ...row, aliases: aliasesOf(row.aliases, (typeof row.packageId === 'string' ? changes.get(row.packageId) : undefined)) }))
    const operations = await this.outbox.forTarget(undefined, { type: 'reception', id: receptionId }, ['pending', 'conflict', 'rejected', 'accepted'])
    return overlay(rows, operations)
  }
}
