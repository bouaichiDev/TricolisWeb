import type { Db } from './db'

/** Réglages locaux non secrets, en JSON (jamais le jeton). */
export class Settings {
  constructor(private readonly db: Db) {}

  async get<T>(key: string): Promise<T | null> {
    const row = await this.db.first<{ value: string }>('SELECT value FROM settings WHERE key = ?', [key])
    return row === null ? null : (JSON.parse(row.value) as T)
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.db.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)])
  }

  async remove(key: string): Promise<void> {
    await this.db.run('DELETE FROM settings WHERE key = ?', [key])
  }
}
