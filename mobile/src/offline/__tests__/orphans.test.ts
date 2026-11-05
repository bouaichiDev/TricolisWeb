import { MediaStore } from '../media'
import { migrate } from '../migrations'
import { IN_USE_MS, ORPHAN_AGE_MS, sweepOrphans } from '../orphans'
import { Outbox } from '../outbox'
import { openNodeDb } from '../testing/nodeDb'

const NOW = new Date('2026-11-01T08:00:00Z')
const OLD = NOW.getTime() - ORPHAN_AGE_MS - 1
const RECENT = NOW.getTime() - ORPHAN_AGE_MS + 60_000
const DIRS = { media: 'docs/media', temp: 'cache/upload' }

async function setup(files: Record<string, number | null>) {
  const db = openNodeDb()
  await migrate(db)
  const present = new Map(Object.entries(files))
  const fs = {
    list: async (directory: string) => [...present].filter(([path]) => path.startsWith(`${directory}/`)).map(([path, modifiedAt]) => ({ path, modifiedAt })),
    remove: async (path: string) => { present.delete(path) },
  }
  return { db, fs, present, outbox: new Outbox(db), media: new MediaStore(db) }
}

describe('balayage des fichiers orphelins au démarrage', () => {
  it('efface toutes les copies en clair restées dans le cache d’envoi', async () => {
    const { db, fs, present } = await setup({ 'cache/upload/a.jpg': RECENT, 'cache/upload/b.png': OLD })

    await sweepOrphans({ db, fs, dirs: DIRS, now: () => NOW })

    expect(present.size).toBe(0)
  })

  it('laisse une copie d’envoi toute récente : l’autre contexte JS l’envoie peut-être en ce moment', async () => {
    const { db, fs, present } = await setup({ 'cache/upload/live.jpg': NOW.getTime() - IN_USE_MS + 1000, 'docs/media/live.jpg.enc.tmp': NOW.getTime() - 1000 })

    await sweepOrphans({ db, fs, dirs: DIRS, now: () => NOW })

    expect(present.size).toBe(2)
  })

  it('efface une photo prise puis abandonnée après 48 h, pas avant', async () => {
    const { db, fs, present } = await setup({ 'docs/media/old.jpg.enc': OLD, 'docs/media/new.jpg.enc': RECENT })

    const report = await sweepOrphans({ db, fs, dirs: DIRS, now: () => NOW })

    expect([...present.keys()]).toEqual(['docs/media/new.jpg.enc'])
    expect(report).toEqual({ temp: 0, media: 1 })
  })

  it('ne touche jamais un fichier connu de la table, quel que soit son statut ou son ancien dossier', async () => {
    const { db, fs, present, outbox, media } = await setup({ 'docs/media/kept.jpg.enc': OLD, 'docs/media/refused.jpg.enc': OLD })
    const id = await outbox.enqueue(undefined, { type: 'proof', payload: {} })
    await media.add(undefined, { sha256: 'kept', path: 'file:///ancien-dossier/media/kept.jpg.enc', operationId: id })
    await media.add(undefined, { sha256: 'refused', path: 'docs/media/refused.jpg.enc', operationId: id })
    await media.markMissing('refused')

    await sweepOrphans({ db, fs, dirs: DIRS, now: () => NOW })

    expect(present.size).toBe(2)
  })

  it('ne touche jamais un fichier cité par une opération, même sans ligne de média', async () => {
    const { db, fs, present, outbox } = await setup({ 'docs/media/cited.jpg.enc': OLD, 'docs/media/cited2.png.enc': OLD })
    await outbox.enqueue(undefined, { type: 'proof', payload: { mediaSha256: 'cited' } })
    await outbox.enqueue(undefined, { type: 'proof', payload: { photoSha256s: ['cited2'] } })

    await sweepOrphans({ db, fs, dirs: DIRS, now: () => NOW })

    expect(present.size).toBe(2)
  })

  it('une écriture interrompue (`.tmp`) part tout de suite ; une date inconnue garde le fichier', async () => {
    const { db, fs, present } = await setup({ 'docs/media/a.jpg.enc.tmp': RECENT, 'docs/media/unknown.jpg.enc': null })

    await sweepOrphans({ db, fs, dirs: DIRS, now: () => NOW })

    expect([...present.keys()]).toEqual(['docs/media/unknown.jpg.enc'])
  })

  it('un fichier verrouillé n’interrompt pas le balayage', async () => {
    const { db, fs, present } = await setup({ 'cache/upload/a.jpg': OLD, 'cache/upload/b.jpg': OLD })
    const remove = fs.remove
    fs.remove = async (path) => { if (path.endsWith('a.jpg')) throw new Error('verrouillé'); await remove(path) }

    await sweepOrphans({ db, fs, dirs: DIRS, now: () => NOW })

    expect([...present.keys()]).toEqual(['cache/upload/a.jpg'])
  })
})

describe('balayage et brouillons', () => {
  it('ne touche jamais une photo citée par un formulaire laissé ouvert, si ancien soit-il', async () => {
    const { db, fs, present } = await setup({ 'docs/media/kept.jpg.enc': OLD, 'docs/media/gone.jpg.enc': OLD })
    await db.run(
      "INSERT INTO activity_drafts (user_id, organization_id, kind, service_id, tour_id, stop_id, order_id, step, data, updated_at) VALUES ('U1', 'O1', 'execution', 'S1', 'T1', 'ST1', NULL, NULL, ?, '2026-10-01T00:00:00Z')",
      [JSON.stringify({ photos: [{ path: 'file:///docs/media/kept.jpg.enc', sha256: 'kept' }] })],
    )

    await sweepOrphans({ db, fs, dirs: DIRS, now: () => NOW })

    expect([...present.keys()]).toEqual(['docs/media/kept.jpg.enc'])
  })
})
