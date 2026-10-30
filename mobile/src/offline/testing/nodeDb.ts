import Database from 'better-sqlite3'

import type { Db, SqlValue } from '../db'

/**
 * `Db` sur better-sqlite3, pour les tests sous Node. Une même instance de
 * fichier rouverte simule le redémarrage de l'application ; les transactions
 * sont sérialisées comme le fait `withExclusiveTransactionAsync`.
 */
export function openNodeDb(file = ':memory:'): Db & { close(): void } {
  const sqlite = new Database(file)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')
  let queue: Promise<unknown> = Promise.resolve()

  const db: Db & { close(): void } = {
    exec: async (sql) => {
      sqlite.exec(sql)
    },
    run: async (sql, params: SqlValue[] = []) => ({ changes: sqlite.prepare(sql).run(...params).changes }),
    all: async <T>(sql: string, params: SqlValue[] = []) => sqlite.prepare(sql).all(...params) as T[],
    first: async <T>(sql: string, params: SqlValue[] = []) => (sqlite.prepare(sql).get(...params) as T | undefined) ?? null,
    transaction: <T>(work: (tx: Db) => Promise<T>) => {
      const next = queue.then(async () => {
        sqlite.exec('BEGIN IMMEDIATE')
        try {
          const result = await work(db)
          sqlite.exec('COMMIT')
          return result
        } catch (error) {
          sqlite.exec('ROLLBACK')
          throw error
        }
      })
      queue = next.catch(() => undefined)
      return next
    },
    close: () => sqlite.close(),
  }

  return db
}
