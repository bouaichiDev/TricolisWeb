import Database from 'better-sqlite3'

import type { Db, SqlValue } from '../db'
import { serialDb } from '../serialDb'

/**
 * `Db` sur better-sqlite3, pour les tests sous Node, avec la même file que
 * l'application (`serialDb`). Une même instance de fichier rouverte simule
 * le redémarrage de l'application.
 */
export function openNodeDb(file = ':memory:'): Db & { close(): void } {
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')

  const db = serialDb({
    exec: async (sql) => {
      sqlite.exec(sql)
    },
    run: async (sql, params: SqlValue[]) => ({ changes: sqlite.prepare(sql).run(...params).changes }),
    all: async <T>(sql: string, params: SqlValue[]) => sqlite.prepare(sql).all(...params) as T[],
    first: async <T>(sql: string, params: SqlValue[]) => (sqlite.prepare(sql).get(...params) as T | undefined) ?? null,
  })

  return { ...db, close: () => sqlite.close() }
}
