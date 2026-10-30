import * as SQLite from 'expo-sqlite'

import type { Db, SqlValue } from './db'

type Executor = Pick<SQLite.SQLiteDatabase, 'execAsync' | 'runAsync' | 'getAllAsync' | 'getFirstAsync'>

function wrap(executor: Executor, root: SQLite.SQLiteDatabase): Db {
  return {
    exec: (sql) => executor.execAsync(sql),
    run: async (sql, params: SqlValue[] = []) => ({ changes: (await executor.runAsync(sql, params)).changes }),
    all: <T>(sql: string, params: SqlValue[] = []) => executor.getAllAsync<T>(sql, params),
    first: <T>(sql: string, params: SqlValue[] = []) => executor.getFirstAsync<T>(sql, params),
    // Exclusive : une requête lancée ailleurs pendant la transaction n'y entre pas.
    transaction: <T>(work: (tx: Db) => Promise<T>) => {
      let result: T
      return root.withExclusiveTransactionAsync(async (txn) => {
        result = await work(wrap(txn, root))
      }).then(() => result)
    },
  }
}

/** Ouvre la base de l'application (fichier privé), en journal WAL. */
export async function openAppDb(name = 'tricolis.db'): Promise<Db> {
  const database = await SQLite.openDatabaseAsync(name)
  await database.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;')

  return wrap(database, database)
}
