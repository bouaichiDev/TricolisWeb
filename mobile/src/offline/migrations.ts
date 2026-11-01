import type { Db } from './db'

/**
 * Schéma local versionné. Une migration ne se modifie jamais une fois livrée :
 * on en ajoute une. `PRAGMA user_version` garde la version appliquée, et
 * rejouer `migrate` ne refait rien.
 *
 * - `outbox` : les opérations écrites hors ligne, dans l'ordre (`seq`), avec
 *   leur statut ; purgées seulement après accusé et rétention.
 * - `entities` : le cache des entités du périmètre (JSON), avec leur parent
 *   pour effacer d'un coup une réception et ses colis.
 * - `referentials` : statuts, transitions, règles servis par l'API.
 * - `sync_state` : curseur et dates par périmètre.
 * - `media` : photos et signatures en attente d'envoi.
 * - `settings` (2) : réglages locaux non secrets — profil de la session pour
 *   démarrer hors ligne. Le jeton, lui, reste dans le stockage sécurisé.
 * - (3) `entities` clé `(type, id, scope)` : une même entité servie au dépôt et
 *   au chauffeur (compte qui a les deux espaces) garde une copie par espace.
 * - (4) `outbox.waits_for` : les opérations à attendre pour l'ordre seul (leur
 *   refus ne fait pas tomber celle-ci, à la différence de `depends_on`).
 */
const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS outbox (
     seq INTEGER PRIMARY KEY AUTOINCREMENT,
     operation_id TEXT NOT NULL UNIQUE,
     type TEXT NOT NULL,
     target_type TEXT,
     target_id TEXT,
     payload TEXT NOT NULL,
     depends_on TEXT NOT NULL DEFAULT '[]',
     entity_version INTEGER,
     occurred_at TEXT NOT NULL,
     status TEXT NOT NULL DEFAULT 'pending',
     attempts INTEGER NOT NULL DEFAULT 0,
     result TEXT,
     updated_at TEXT NOT NULL
   );
   CREATE INDEX IF NOT EXISTS outbox_status ON outbox (status, seq);
   CREATE TABLE IF NOT EXISTS entities (
     type TEXT NOT NULL,
     id TEXT NOT NULL,
     scope TEXT NOT NULL,
     parent_id TEXT,
     data TEXT NOT NULL,
     PRIMARY KEY (type, id)
   );
   CREATE INDEX IF NOT EXISTS entities_parent ON entities (parent_id);
   CREATE TABLE IF NOT EXISTS referentials (key TEXT PRIMARY KEY, data TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS sync_state (
     scope TEXT PRIMARY KEY,
     cursor TEXT,
     bootstrapped_at TEXT,
     last_sync_at TEXT,
     last_error TEXT
   );
   CREATE TABLE IF NOT EXISTS media (
     sha256 TEXT PRIMARY KEY,
     path TEXT NOT NULL,
     operation_id TEXT NOT NULL,
     document_id TEXT,
     status TEXT NOT NULL DEFAULT 'pending',
     attempts INTEGER NOT NULL DEFAULT 0
   );`,
  'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);',
  `CREATE TABLE entities_by_scope (
     type TEXT NOT NULL,
     id TEXT NOT NULL,
     scope TEXT NOT NULL,
     parent_id TEXT,
     data TEXT NOT NULL,
     PRIMARY KEY (type, id, scope)
   );
   INSERT INTO entities_by_scope (type, id, scope, parent_id, data) SELECT type, id, scope, parent_id, data FROM entities;
   DROP TABLE entities;
   ALTER TABLE entities_by_scope RENAME TO entities;
   CREATE INDEX IF NOT EXISTS entities_parent ON entities (parent_id, scope);`,
  "ALTER TABLE outbox ADD COLUMN waits_for TEXT NOT NULL DEFAULT '[]';",
]

export const SCHEMA_VERSION = MIGRATIONS.length

/** Applique les migrations manquantes ; rend la version atteinte. */
export async function migrate(db: Db): Promise<number> {
  const row = await db.first<{ user_version: number }>('PRAGMA user_version')
  let version = row?.user_version ?? 0

  for (; version < MIGRATIONS.length; version++) {
    const target = version + 1
    await db.transaction(async (tx) => {
      await tx.exec(MIGRATIONS[version])
      await tx.exec(`PRAGMA user_version = ${target}`)
    })
  }

  return version
}
