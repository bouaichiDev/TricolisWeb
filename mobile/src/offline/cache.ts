import type { Db, SqlValue } from './db'
import type { EntityRows, Referentials } from './transport'

/**
 * Clés du protocole → types du cache. `parent` : le champ qui rattache
 * l'enfant (effacement en cascade) ; `children` : la clé des enfants dont le
 * parent arrive toujours avec la liste complète ; `snapshot` : la liste
 * arrive toujours entière (emplacements du dépôt), elle remplace celle du
 * périmètre.
 */
const TYPES: Record<string, { type: string; parent?: string; children?: string; snapshot?: boolean }> = {
  receptions: { type: 'reception', children: 'receptionPackages' },
  receptionPackages: { type: 'reception_package', parent: 'receptionId' },
  packages: { type: 'package' },
  stockLocations: { type: 'stock_location', snapshot: true },
  // Palettes actives du dépôt : liste entière (une palette démontée en sort).
  pallets: { type: 'pallet', snapshot: true },
  // Colis inconnus signalés et encore ouverts du dépôt : liste entière, une exception traitée en sort.
  receptionExceptions: { type: 'reception_exception', snapshot: true },
  tours: { type: 'tour', snapshot: true, children: 'tourPackages' },
  tourPackages: { type: 'tour_package', parent: 'tourId' },
  // Quais actifs du dépôt, proposés à la fin de préparation (écart 9) : liste entière.
  depotDocks: { type: 'depot_dock', snapshot: true },
  tourStops: { type: 'tour_stop', parent: 'tourId', snapshot: true },
  // Retours de tournée du dépôt : lignes imbriquées, liste servie entière (un retour clôturé en sort, sauf colis manquants).
  tourReturns: { type: 'tour_return', snapshot: true },
  // Activités du chauffeur (service, pauses, attentes) : depuis la veille, plus celles encore ouvertes, liste entière.
  driverActivities: { type: 'driver_activity', snapshot: true },
  // Colis du dernier chargement du chauffeur, resté dans son camion alors que la tournée lui a échappé : liste entière.
  truckRestitutions: { type: 'truckRestitution', snapshot: true },
  // Flux du dépôt (finalisation) : retraits attendus, transferts au départ et à l'arrivée, inventaires en cours,
  // dépôts de destination. Chaque liste est servie entière (un flux terminé en sort).
  depotPickups: { type: 'depot_pickup', snapshot: true },
  depotTransfers: { type: 'depot_transfer', snapshot: true },
  packageInventories: { type: 'package_inventory', snapshot: true },
  transferDepots: { type: 'transfer_depot', snapshot: true },
}

type Row = { id: string } & Record<string, unknown>

/**
 * Le cache des entités du périmètre : ce que l'application affiche hors
 * ligne. Le serveur reste la vérité : une entité y entre par le
 * téléchargement ou les changements, et en sort par une tombstone de son
 * périmètre, par la liste complète des enfants de son parent, ou en quittant
 * la fenêtre de conservation.
 */
export class EntityCache {
  constructor(private readonly db: Db) {}

  async put(tx: Db | undefined, type: string, row: Row, scope: string, parentId: string | null = null, generation: number | null = null): Promise<void> {
    await (tx ?? this.db).run(
      `INSERT INTO entities (type, id, scope, parent_id, data, generation) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (type, id, scope) DO UPDATE SET parent_id = excluded.parent_id, data = excluded.data, generation = excluded.generation`,
      [type, row.id, scope, parentId, JSON.stringify(row), generation],
    )
  }

  /**
   * Une entité d'un espace : `space` est un périmètre (`driver`) ou un motif
   * (`depot:%` : tout dépôt). Une même entité peut exister dans deux espaces.
   */
  async get<T extends Row = Row>(type: string, id: string, space: string): Promise<T | null> {
    const row = await this.db.first<{ data: string }>('SELECT data FROM entities WHERE type = ? AND id = ? AND scope LIKE ?', [type, id, space])
    return row === null ? null : (JSON.parse(row.data) as T)
  }

  async list<T extends Row = Row>(type: string, space: string, parentId?: string): Promise<T[]> {
    const rows = parentId === undefined
      ? await this.db.all<{ data: string }>('SELECT data FROM entities WHERE type = ? AND scope LIKE ? ORDER BY id', [type, space])
      : await this.db.all<{ data: string }>('SELECT data FROM entities WHERE type = ? AND scope LIKE ? AND parent_id = ? ORDER BY id', [type, space, parentId])
    return rows.map((row) => JSON.parse(row.data) as T)
  }

  /** Les entités d'un type servies pour un périmètre (les colis d'un dépôt). */
  async inScope<T extends Row = Row>(type: string, scope: string): Promise<T[]> {
    const rows = await this.db.all<{ data: string }>('SELECT data FROM entities WHERE type = ? AND scope = ? ORDER BY id', [type, scope])
    return rows.map((row) => JSON.parse(row.data) as T)
  }

  /** `generation` : le téléchargement en cours, qui marque ce qu'il sert (voir `sweep`). */
  async applyRows(tx: Db, rows: EntityRows, scope: string, generation: number | null = null): Promise<number> {
    let count = 0
    // Une liste entière remplace la précédente, enfants compris — avant toute écriture, quel que soit l'ordre des clés.
    for (const key of Object.keys(rows)) {
      const definition = TYPES[key]
      if (!definition?.snapshot) continue
      await tx.run('DELETE FROM entities WHERE type = ? AND scope = ?', [definition.type, scope])
      if (definition.children) await tx.run('DELETE FROM entities WHERE type = ? AND scope = ?', [TYPES[definition.children].type, scope])
    }
    for (const [key, entries] of Object.entries(rows)) {
      const definition = TYPES[key]
      if (definition === undefined) continue
      for (const entry of entries) {
        const parent = definition.parent === undefined ? null : (entry[definition.parent] as string | undefined) ?? null
        await this.put(tx, definition.type, entry, scope, parent, generation)
        count++
      }
      if (definition.children !== undefined) await this.dropMissingChildren(tx, entries, rows[definition.children] ?? [], definition.children, scope)
    }
    return count
  }

  /** Les lignes sans les instantanés ni leurs enfants : le serveur les dit inchangés, ils ne remplacent rien. */
  withoutSnapshots(rows: EntityRows): EntityRows {
    const omitted = new Set(Object.entries(TYPES).flatMap(([key, definition]) => (definition.snapshot ? [key, ...(definition.children ? [definition.children] : [])] : [])))
    return Object.fromEntries(Object.entries(rows).filter(([key]) => !omitted.has(key)))
  }

  /** Le numéro du prochain téléchargement du périmètre. */
  async nextGeneration(scope: string): Promise<number> {
    const row = await this.db.first<{ last: number | null }>('SELECT MAX(generation) AS last FROM entities WHERE scope = ?', [scope])
    return (row?.last ?? 0) + 1
  }

  /** Un téléchargement complet fait foi : ce qu'il n'a pas servi quitte le périmètre. Le reste de la base n'est pas touché. */
  async sweep(tx: Db, scope: string, generation: number): Promise<void> {
    await tx.run('DELETE FROM entities WHERE scope = ? AND generation IS NOT ?', [scope, generation])
  }

  /** Une tombstone n'efface que dans le périmètre qui l'a envoyée. */
  async remove(tx: Db, type: string, id: string, scope: string): Promise<void> {
    await tx.run('DELETE FROM entities WHERE parent_id = ? AND scope = ?', [id, scope])
    await tx.run('DELETE FROM entities WHERE type = ? AND id = ? AND scope = ?', [type, id, scope])
  }

  /** Retire les réceptions clôturées avant `cutoff` (ISO), avec leurs colis. */
  async evictClosedBefore(tx: Db, cutoff: string): Promise<void> {
    const old = await tx.all<{ id: string }>(
      "SELECT id FROM entities WHERE type = 'reception' AND julianday(json_extract(data, '$.closedAt')) < julianday(?)", [cutoff])
    for (const { id } of old) {
      await tx.run('DELETE FROM entities WHERE parent_id = ?', [id])
      await tx.run("DELETE FROM entities WHERE type = 'reception' AND id = ?", [id])
    }
  }

  /** Les périmètres présents sur l'appareil (cache, curseur ou téléchargement en cours). */
  async scopes(): Promise<string[]> {
    const rows = await this.db.all<{ scope: string }>('SELECT scope FROM entities UNION SELECT scope FROM sync_state UNION SELECT scope FROM bootstrap_checkpoints')
    return rows.map((row) => row.scope)
  }

  /** Efface tout un périmètre (refusé par le serveur, ou plus servi). */
  async dropScope(tx: Db, scope: string): Promise<void> {
    await tx.run('DELETE FROM entities WHERE scope = ?', [scope])
    await tx.run('DELETE FROM sync_state WHERE scope = ?', [scope])
    await tx.run('DELETE FROM bootstrap_checkpoints WHERE scope = ?', [scope])
  }

  /** Efface tout le cache et les curseurs (un autre compte sur l'appareil). */
  async clear(tx: Db): Promise<void> {
    await tx.run('DELETE FROM entities')
    await tx.run('DELETE FROM sync_state')
    await tx.run('DELETE FROM bootstrap_checkpoints')
    await tx.run('DELETE FROM referentials')
  }

  async saveReferential(tx: Db, referentials: Referentials): Promise<void> {
    await tx.run('INSERT INTO referentials (key, data) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET data = excluded.data', ['all', JSON.stringify(referentials)])
  }

  async referential(): Promise<Referentials | null> {
    const row = await this.db.first<{ data: string }>("SELECT data FROM referentials WHERE key = 'all'")
    return row === null ? null : (JSON.parse(row.data) as Referentials)
  }

  private async dropMissingChildren(tx: Db, parents: Row[], children: Row[], childKey: string, scope: string): Promise<void> {
    const { type: childType, parent: link = '' } = TYPES[childKey]
    for (const parent of parents) {
      const kept = children.filter((child) => child[link] === parent.id).map((child) => child.id)
      const params: SqlValue[] = [childType, parent.id, scope, ...kept]
      const notIn = kept.length === 0 ? '' : ` AND id NOT IN (${kept.map(() => '?').join(', ')})`
      await tx.run(`DELETE FROM entities WHERE type = ? AND parent_id = ? AND scope = ?${notIn}`, params)
    }
  }
}
