import * as SQLite from 'expo-sqlite'

import type { Db } from './db'
import { serialDb } from './serialDb'

/**
 * Ouvre la base de l'application (fichier privé), en journal WAL, sur une
 * seule connexion dont tous les appels passent par une même file
 * (`serialDb`). `busy_timeout` couvre en plus tout accès concurrent venu
 * d'ailleurs (tâche de fond, outil de débogage).
 *
 * `synchronous = FULL` : en WAL, `NORMAL` peut perdre les dernières validations
 * sur une coupure brutale (batterie, plantage du système) — ici, un scan ou une
 * preuve que l'agent a vus enregistrés. Le coût est une écriture disque par
 * transaction, or les écritures suivent le rythme d'un agent et un passage regroupe
 * les siennes par lots.
 */
export async function openAppDb(name = 'tricolis.db'): Promise<Db> {
  const database = await SQLite.openDatabaseAsync(name)
  await database.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000; PRAGMA synchronous = FULL;')

  return serialDb({
    exec: (sql) => database.execAsync(sql),
    run: async (sql, params) => ({ changes: (await database.runAsync(sql, params)).changes }),
    all: (sql, params) => database.getAllAsync(sql, params),
    first: (sql, params) => database.getFirstAsync(sql, params),
  })
}
