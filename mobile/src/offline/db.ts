/**
 * La base locale vue par le moteur hors ligne.
 *
 * Deux implémentations : `expo-sqlite` dans l'application, `better-sqlite3`
 * sous Node pour les tests. Le moteur ne connaît que cette interface : il se
 * teste contre une vraie SQLite, sans émulateur.
 */
export type SqlValue = string | number | null

export interface Db {
  /** Plusieurs instructions, sans paramètres (schéma, PRAGMA). */
  exec(sql: string): Promise<void>
  run(sql: string, params?: SqlValue[]): Promise<{ changes: number }>
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>
  first<T>(sql: string, params?: SqlValue[]): Promise<T | null>
  /**
   * Transaction exclusive : seules les requêtes faites sur `tx` en font partie,
   * et un échec annule tout. Écrire l'entité locale et son opération dans la
   * même transaction garantit qu'aucune des deux n'existe sans l'autre.
   */
  transaction<T>(work: (tx: Db) => Promise<T>): Promise<T>
}
