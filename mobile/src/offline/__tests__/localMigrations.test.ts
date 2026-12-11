import { migrate, SCHEMA_VERSION } from '../migrations'
import { MediaStore } from '../media'
import { Outbox } from '../outbox'
import { openNodeDb } from '../testing/nodeDb'

/** Une base de la phase 9 (version 6), avec ce qu'un appareil en service y a écrit. */
async function atVersion6() {
  const db = openNodeDb()
  await migrate(db)
  await db.exec(`DROP TABLE bootstrap_checkpoints;
    ALTER TABLE media DROP COLUMN failures;
    ALTER TABLE media DROP COLUMN next_attempt_at;
    PRAGMA user_version = 6;`)
  await db.run(`INSERT INTO outbox (operation_id, type, payload, occurred_at, updated_at, attempts, retry_since) VALUES ('op', 'tour.stop.proof', '{}', '2026-11-01', '2026-11-01', 4, '2026-11-01')`)
  await db.run(`INSERT INTO media (sha256, path, operation_id, attempts) VALUES ('sha', 'docs/media/sha.jpg.enc', 'op', 2)`)
  await db.run(`INSERT INTO sync_state (scope, cursor, etag, bootstrapped_at) VALUES ('driver', 'c1', 'E1', '2026-11-01')`)
  await db.run(`INSERT INTO entities (type, id, scope, data, generation) VALUES ('package', 'K1', 'depot:D1', '{"id":"K1"}', 3)`)
  return db
}

describe('migrations locales 7 et 8', () => {
  it('sont additives : rien de ce que l’appareil a écrit ne bouge, et le fichier en attente repart sans délai', async () => {
    const db = await atVersion6()

    expect(await migrate(db)).toBe(SCHEMA_VERSION)

    expect(await db.first('SELECT attempts, retry_since FROM outbox')).toEqual({ attempts: 4, retry_since: '2026-11-01' })
    expect(await db.first('SELECT path, operation_id, status, attempts, failures, next_attempt_at FROM media')).toEqual({ path: 'docs/media/sha.jpg.enc', operation_id: 'op', status: 'pending', attempts: 2, failures: 0, next_attempt_at: null })
    expect(await db.first('SELECT cursor, etag, bootstrapped_at FROM sync_state')).toEqual({ cursor: 'c1', etag: 'E1', bootstrapped_at: '2026-11-01' })
    expect(await db.first('SELECT generation FROM entities')).toEqual({ generation: 3 })
    expect(await db.first('SELECT COUNT(*) AS total FROM bootstrap_checkpoints')).toEqual({ total: 0 })
    expect(await new MediaStore(db).due(new Date())).toHaveLength(1)
    expect(await new Outbox(db).counts()).toMatchObject({ pending: 1 })
  })

  it('se rejouent sans rien refaire', async () => {
    const db = await atVersion6()
    await migrate(db)

    await expect(migrate(db)).resolves.toBe(SCHEMA_VERSION)
  })

  it('sont transactionnelles : un échec laisse la version et le schéma d’avant, et se retente', async () => {
    const db = await atVersion6()
    // La seconde colonne existe déjà : la migration 7 échoue après avoir ajouté la première.
    await db.exec('ALTER TABLE media ADD COLUMN next_attempt_at TEXT;')

    await expect(migrate(db)).rejects.toThrow('next_attempt_at')

    expect(await db.first<{ user_version: number }>('PRAGMA user_version')).toEqual({ user_version: 6 })
    await expect(db.first('SELECT failures FROM media')).rejects.toThrow('failures')

    await db.exec('ALTER TABLE media DROP COLUMN next_attempt_at;')
    await expect(migrate(db)).resolves.toBe(SCHEMA_VERSION)
    expect(await db.first('SELECT path FROM media')).toEqual({ path: 'docs/media/sha.jpg.enc' })
  })
})
