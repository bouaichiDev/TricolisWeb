import type { Db } from './db'

/** Refus temporaires d'une même opération avant de la mettre à l'écart de la file (environ 1 h de reprises). */
export const MAX_RETRIES = 20
/** Une opération à l'écart est retentée à ce rythme, sans bloquer celles qui la suivent. */
export const PARK_MS = 60 * 60_000

/** Une opération à l'écart maintenant : trop de refus temporaires, et le dernier est récent. */
export const PARKED = "status = 'pending' AND attempts >= ? AND retry_since IS NOT NULL AND updated_at > ?"
export const parkedParams = (now: Date) => [MAX_RETRIES, new Date(now.getTime() - PARK_MS).toISOString()]

/** Le serveur n'a jamais vu l'opération : seul son fichier ne passe pas. */
export const MEDIA_FAILED = 'media_failed'
/** Échecs d'un même fichier avant que son opération se voie « à traiter » (quelques dizaines de minutes de reprises). */
export const MEDIA_ISSUE_AFTER = 5

/** Une opération en attente que l'agent doit voir : à l'écart, ou retenue par un fichier qui échoue sans cesse. */
export const STUCK = `(${PARKED}) OR (status = 'pending' AND operation_id IN (SELECT operation_id FROM media WHERE status = 'pending' AND failures >= ?))`
export const stuckParams = (now: Date) => [...parkedParams(now), MEDIA_ISSUE_AFTER]

/**
 * Les opérations en attente qui ne peuvent pas partir maintenant : celles dont
 * un média attend l'envoi, celles mises à l'écart, et toute leur descendance
 * (`depends_on` et `waits_for`, de proche en proche) — envoyée, elle ne ferait
 * que recevoir `dependency_pending` et bloquer son lot. Le graphe n'est lu que
 * s'il y a une retenue : le cas courant reste une lecture simple.
 *
 * Une opération que le serveur refuse pour l'instant retient aussi ce qui la suit sur
 * la même cible, sans lien déclaré : une arrivée à l'écart ne se fait pas doubler par ses
 * livraisons, que le serveur refuserait définitivement. Les autres tournées continuent.
 * Pas quand seul son fichier ne passe pas (`MEDIA_FAILED`) : une photo bloquée ne retient
 * pas toute une tournée, les gestes qui l'exigent le déclarent (`depends_on`, `waits_for`).
 */
export async function heldOperations(db: Db, now: Date): Promise<Set<string>> {
  const roots = await db.all<{ id: string }>(
    `SELECT media.operation_id AS id FROM media JOIN outbox ON outbox.operation_id = media.operation_id AND outbox.status = 'pending' WHERE media.status = 'pending'
     UNION SELECT operation_id FROM outbox WHERE ${PARKED}
     UNION SELECT later.operation_id FROM (
         SELECT seq, target_type, target_id FROM outbox
         WHERE ${PARKED} AND target_id IS NOT NULL AND COALESCE(json_extract(result, '$.code'), '') <> '${MEDIA_FAILED}'
       ) AS stuck
       JOIN outbox AS later ON later.target_type = stuck.target_type AND later.target_id = stuck.target_id AND later.seq > stuck.seq
       WHERE later.status = 'pending'`,
    [...parkedParams(now), ...parkedParams(now)],
  )
  const held = new Set(roots.map((root) => root.id))
  if (held.size === 0) return held

  const rows = await db.all<{ operation_id: string; depends_on: string; waits_for: string }>(
    "SELECT operation_id, depends_on, waits_for FROM outbox WHERE status = 'pending' AND (depends_on <> '[]' OR waits_for <> '[]')")
  const followers = new Map<string, string[]>()
  for (const row of rows) {
    for (const before of [...(JSON.parse(row.depends_on) as string[]), ...(JSON.parse(row.waits_for) as string[])]) {
      followers.set(before, [...(followers.get(before) ?? []), row.operation_id])
    }
  }

  const queue = [...held]
  while (queue.length > 0) {
    for (const follower of followers.get(queue.pop() as string) ?? []) {
      if (held.has(follower)) continue
      held.add(follower)
      queue.push(follower)
    }
  }
  return held
}
