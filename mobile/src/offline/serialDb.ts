import type { Db, SqlValue } from './db'

/** Une connexion SQLite brute : chaque appel part tel quel. */
export interface RawConnection {
  exec(sql: string): Promise<void>
  run(sql: string, params: SqlValue[]): Promise<{ changes: number }>
  all<T>(sql: string, params: SqlValue[]): Promise<T[]>
  first<T>(sql: string, params: SqlValue[]): Promise<T | null>
}

/**
 * Une seule connexion, une seule file : chaque requête attend la précédente,
 * et une transaction garde la file jusqu'à sa fin. Rien d'autre ne s'y glisse
 * — une écriture lancée ailleurs pendant ce temps attend son tour au lieu
 * d'entrer dans la transaction (connexion partagée) ou d'échouer sur
 * `database is locked` (seconde connexion).
 *
 * À l'intérieur d'une transaction, n'utiliser que `tx` : appeler la base
 * racine y attendrait la fin de la transaction elle-même.
 */
export function serialDb(raw: RawConnection): Db {
  let queue: Promise<unknown> = Promise.resolve()

  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = queue.then(work)
    queue = next.catch(() => undefined)
    return next
  }

  const direct: Db = {
    exec: (sql) => raw.exec(sql),
    run: (sql, params: SqlValue[] = []) => raw.run(sql, params),
    all: <T>(sql: string, params: SqlValue[] = []) => raw.all<T>(sql, params),
    first: <T>(sql: string, params: SqlValue[] = []) => raw.first<T>(sql, params),
    transaction: () => Promise.reject(new Error('Transaction imbriquée non prise en charge.')),
  }

  return {
    exec: (sql) => inTurn(() => direct.exec(sql)),
    run: (sql, params) => inTurn(() => direct.run(sql, params)),
    all: <T>(sql: string, params?: SqlValue[]) => inTurn(() => direct.all<T>(sql, params)),
    first: <T>(sql: string, params?: SqlValue[]) => inTurn(() => direct.first<T>(sql, params)),
    transaction: <T>(work: (tx: Db) => Promise<T>) => inTurn(async () => {
      await raw.exec('BEGIN IMMEDIATE')
      try {
        const result = await work(direct)
        await raw.exec('COMMIT')
        return result
      } catch (error) {
        await raw.exec('ROLLBACK')
        throw error
      }
    }),
  }
}
