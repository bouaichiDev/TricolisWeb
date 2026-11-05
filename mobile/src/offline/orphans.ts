import type { Db } from './db'
import type { FileSystem } from './secureFiles'

/** Une photo prise puis abandonnée (écran fermé sans enregistrer) reste au moins ce temps : l'écran peut être encore ouvert. */
export const ORPHAN_AGE_MS = 48 * 3_600_000
/** Une copie d'envoi vit le temps d'un envoi (120 s au plus). Plus jeune, elle sert peut-être encore : l'autre contexte JS (tâche de fond) démarre aussi ce balayage. */
export const IN_USE_MS = 10 * 60_000

interface Sweep {
  db: Db
  fs: Pick<FileSystem, 'list' | 'remove'>
  dirs: { media: string; temp: string }
  now: () => Date
}

const nameOf = (path: string) => path.split('/').pop() as string

/**
 * Au démarrage : les copies en clair d'envoi laissées par un arrêt brutal, les
 * écritures interrompues (les deux, passé `IN_USE_MS`), et les médias que plus rien ne cite depuis 48 h. Jamais
 * un fichier connu de la table `media`, quel que soit son statut (preuve refusée,
 * illisible), ni cité par une opération. Un échec laisse le fichier pour la prochaine fois.
 */
export async function sweepOrphans({ db, fs, dirs, now }: Sweep): Promise<{ temp: number; media: number }> {
  const removed = { temp: 0, media: 0 }
  const remove = async (path: string, kind: keyof typeof removed) => {
    await fs.remove(path).then(() => { removed[kind]++ }, () => undefined)
  }

  const settled = (file: { modifiedAt: number | null }) => file.modifiedAt !== null && now().getTime() - file.modifiedAt >= IN_USE_MS

  for (const file of await fs.list(dirs.temp).catch(() => [])) {
    if (settled(file)) await remove(file.path, 'temp')
  }

  const files = await fs.list(dirs.media).catch(() => [])
  if (files.length === 0) return removed

  const known = new Set((await db.all<{ path: string }>('SELECT path FROM media')).map((row) => nameOf(row.path)))
  for (const file of files) {
    const name = nameOf(file.path)
    if (name.endsWith('.tmp')) {
      if (settled(file)) await remove(file.path, 'media')
      continue
    }
    if (known.has(name) || file.modifiedAt === null || now().getTime() - file.modifiedAt < ORPHAN_AGE_MS) continue

    const stem = name.split('.')[0]
    const cited = await db.first('SELECT 1 AS found FROM outbox WHERE instr(payload, ?) > 0 UNION ALL SELECT 1 FROM activity_drafts WHERE instr(data, ?) > 0 LIMIT 1', [stem, stem])
    if (cited === null) await remove(file.path, 'media')
  }
  return removed
}
