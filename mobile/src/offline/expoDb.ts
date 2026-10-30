import * as SQLite from 'expo-sqlite'

import type { Db } from './db'
import { serialDb } from './serialDb'

/**
 * Ouvre la base de l'application (fichier privé), en journal WAL, sur une
 * seule connexion dont tous les appels passent par une même file
 * (`serialDb`). `busy_timeout` couvre en plus tout accès concurrent venu
 * d'ailleurs (tâche de fond, outil de débogage).
 */
export async function openAppDb(name = 'tricolis.db'): Promise<Db> {
  const database = await SQLite.openDatabaseAsync(name)
  await database.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')

  return serialDb({
    exec: (sql) => database.execAsync(sql),
    run: async (sql, params) => ({ changes: (await database.runAsync(sql, params)).changes }),
    all: (sql, params) => database.getAllAsync(sql, params),
    first: (sql, params) => database.getFirstAsync(sql, params),
  })
}
