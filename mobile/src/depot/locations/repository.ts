import { EntityCache } from '@/offline/cache'
import type { Db } from '@/offline/db'
import { newUlid } from '@/offline/ids'
import { Outbox } from '@/offline/outbox'

import type { PackageRow, StockLocationRow } from '../stock/types'

export const LOCATION_SAVE = 'location.save'

/** Ce que l'agent saisit pour un emplacement ; le code est obligatoire, le reste suit le modèle existant. */
export interface LocationInput {
  code: string
  barcode?: string | null
  zone?: string | null
  aisle?: string | null
  rack?: string | null
  level?: string | null
  status?: string | null
}

/** Un emplacement vu par l'agent : celui servi, recouvert de sa création ou de sa modification en attente. */
export interface LocationView extends StockLocationRow {
  waiting: boolean
  problem: string | null
}

const scope = (depotId: string) => `depot:${depotId}`
const norm = (value: unknown) => (typeof value === 'string' ? value.trim().toLowerCase() : '')

/**
 * Les emplacements du dépôt sur l'appareil, créés ou modifiés hors ligne compris : un emplacement créé ici se scanne
 * et reçoit palettes et colis avant même la synchronisation (l'identifiant vient de l'appareil). Un refus du serveur
 * (code déjà pris) reste visible sur la ligne.
 */
export class LocationRepository {
  private readonly cache: EntityCache
  private readonly outbox: Outbox

  constructor(private readonly db: Db) {
    this.cache = new EntityCache(db)
    this.outbox = new Outbox(db)
  }

  async list(depotId: string, search = ''): Promise<LocationView[]> {
    const served = await this.cache.inScope<StockLocationRow>('stock_location', scope(depotId))
    const operations = (await this.outbox.ofTypes(undefined, [LOCATION_SAVE], ['pending', 'rejected'])).filter((entry) => entry.payload.depotId === depotId)
    const views = new Map<string, LocationView>(served.map((row) => [row.id, { ...row, waiting: false, problem: null }]))
    for (const entry of operations) {
      const id = String(entry.payload.locationId)
      const { code, barcode, zone, aisle, rack, level, status } = entry.payload as Record<string, string | null>
      const current = views.get(id)
      if (entry.status === 'rejected') {
        // Refusé : un emplacement servi garde ses valeurs ; une création refusée reste visible avec le motif, pour être corrigée.
        views.set(id, current ? { ...current, problem: entry.result?.message ?? null }
          : { id, depotId, status: 'active', code: String(code), barcode: barcode ?? null, zone: zone ?? null, aisle, rack, level, waiting: false, problem: entry.result?.message ?? null } as LocationView)
        continue
      }
      views.set(id, { ...(current ?? { id, depotId, status: 'active' }), code: String(code), barcode: barcode ?? null, zone: zone ?? null, aisle, rack, level, ...(status ? { status } : {}), waiting: true, problem: null } as LocationView)
    }
    const needle = norm(search)
    return [...views.values()].filter((row) => needle === '' || [row.code, row.barcode, row.zone, row.aisle, row.rack].some((value) => norm(value).includes(needle)))
      .sort((a, b) => a.code.localeCompare(b.code))
  }

  /** L'emplacement scanné : par code-barres, puis par code. */
  async find(depotId: string, code: string): Promise<LocationView | null> {
    const wanted = norm(code)
    if (wanted === '') return null
    const all = await this.list(depotId)
    return all.find((row) => norm(row.barcode) === wanted) ?? all.find((row) => norm(row.code) === wanted) ?? null
  }

  /** Les colis posés à cet emplacement (palette comprise), tels que le stock les sert. */
  async packagesAt(depotId: string, locationId: string): Promise<PackageRow[]> {
    return (await this.cache.inScope<PackageRow>('package', scope(depotId))).filter((row) => row.locationId === locationId)
  }

  /** Créer (identifiant tiré ici) ou modifier un emplacement. Le code est obligatoire. */
  async save(depotId: string, input: LocationInput, existingId?: string): Promise<string> {
    const code = input.code.trim()
    if (code === '') throw new Error('Indiquez le code de l’emplacement.')
    const locationId = existingId ?? newUlid()
    const clean = (value: string | null | undefined) => (value ?? '').trim() || null
    await this.outbox.enqueue(undefined, {
      type: LOCATION_SAVE, target: { type: 'location', id: locationId },
      payload: { depotId, locationId, code, barcode: clean(input.barcode), zone: clean(input.zone), aisle: clean(input.aisle), rack: clean(input.rack), level: clean(input.level), ...(input.status ? { status: input.status } : {}) },
    })
    return locationId
  }
}
