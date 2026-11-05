import type { Db } from '@/offline/db'

/** Ce qui identifie le propriétaire d'un brouillon : jamais restauré pour un autre compte, ni une autre organisation. */
export interface DraftOwner {
  userId: string
  organizationId: string
}

/** Le formulaire en cours sur une prestation. Ouvert à la fermeture de l'application, il se rouvre. */
export type DraftKind = 'execution' | 'proof' | 'claim' | 'collection'

export interface DraftTarget {
  tourId: string
  stopId: string
  serviceId: string
  orderId: string | null
}

export interface ActivityDraft<T = unknown> extends DraftTarget {
  kind: DraftKind
  /** La sous-étape du formulaire, s'il en a. */
  step: string | null
  /** Quantités, textes et références des photos locales, tels que saisis. */
  data: T
  updatedAt: string
}

export type DraftInput<T> = Omit<ActivityDraft<T>, 'updatedAt'>

/** Ce dont les écrans ont besoin : une base en test, un simple tableau pour les écrans qui n'en ont pas. */
export interface Drafts {
  save<T>(owner: DraftOwner, draft: DraftInput<T>): Promise<void>
  get<T>(owner: DraftOwner, kind: DraftKind, serviceId: string): Promise<ActivityDraft<T> | null>
  list(owner: DraftOwner): Promise<ActivityDraft[]>
  remove(owner: DraftOwner, kind: DraftKind, serviceId: string): Promise<void>
}

interface Row {
  kind: DraftKind
  service_id: string
  tour_id: string
  stop_id: string
  order_id: string | null
  step: string | null
  data: string
  updated_at: string
}

const toDraft = <T>(row: Row): ActivityDraft<T> => ({
  kind: row.kind, serviceId: row.service_id, tourId: row.tour_id, stopId: row.stop_id, orderId: row.order_id, step: row.step, data: JSON.parse(row.data) as T, updatedAt: row.updated_at,
})

/**
 * Les formulaires pas encore enregistrés, dans SQLite, par utilisateur et organisation. Une fermeture brutale, une déconnexion ou une panne de réseau
 * ne les touchent pas : seuls l'enregistrement du geste, une annulation explicite ou l'arrivée d'un autre compte les retirent.
 * Le temps et l'état d'une prestation n'y sont pas : ce sont les opérations et le cache qui les disent, pour qu'il n'y ait qu'une vérité.
 */
export class DraftStore implements Drafts {
  constructor(private readonly db: Db, private readonly now: () => Date = () => new Date()) {}

  async save<T>(owner: DraftOwner, draft: DraftInput<T>): Promise<void> {
    await this.db.run(
      `INSERT INTO activity_drafts (user_id, organization_id, kind, service_id, tour_id, stop_id, order_id, step, data, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, organization_id, kind, service_id) DO UPDATE SET tour_id = excluded.tour_id, stop_id = excluded.stop_id, order_id = excluded.order_id, step = excluded.step, data = excluded.data, updated_at = excluded.updated_at`,
      [owner.userId, owner.organizationId, draft.kind, draft.serviceId, draft.tourId, draft.stopId, draft.orderId, draft.step, JSON.stringify(draft.data), this.now().toISOString()],
    )
  }

  async get<T>(owner: DraftOwner, kind: DraftKind, serviceId: string): Promise<ActivityDraft<T> | null> {
    const row = await this.db.first<Row>('SELECT * FROM activity_drafts WHERE user_id = ? AND organization_id = ? AND kind = ? AND service_id = ?', [owner.userId, owner.organizationId, kind, serviceId])
    return row === null ? null : toDraft<T>(row)
  }

  async list(owner: DraftOwner): Promise<ActivityDraft[]> {
    const rows = await this.db.all<Row>('SELECT * FROM activity_drafts WHERE user_id = ? AND organization_id = ? ORDER BY updated_at DESC', [owner.userId, owner.organizationId])
    return rows.map((row) => toDraft(row))
  }

  async remove(owner: DraftOwner, kind: DraftKind, serviceId: string): Promise<void> {
    await this.db.run('DELETE FROM activity_drafts WHERE user_id = ? AND organization_id = ? AND kind = ? AND service_id = ?', [owner.userId, owner.organizationId, kind, serviceId])
  }
}

/** En mémoire : pour les écrans testés sans base. */
export function memoryDrafts(): Drafts {
  const rows = new Map<string, ActivityDraft>()
  const at = (owner: DraftOwner, kind: DraftKind, serviceId: string) => `${owner.userId}|${owner.organizationId}|${kind}|${serviceId}`

  return {
    save: async (owner, draft) => { rows.set(at(owner, draft.kind, draft.serviceId), { ...draft, updatedAt: new Date().toISOString() }) },
    get: async <T>(owner: DraftOwner, kind: DraftKind, serviceId: string) => (rows.get(at(owner, kind, serviceId)) as ActivityDraft<T> | undefined) ?? null,
    list: async (owner) => [...rows.entries()].filter(([key]) => key.startsWith(`${owner.userId}|${owner.organizationId}|`)).map(([, draft]) => draft),
    remove: async (owner, kind, serviceId) => { rows.delete(at(owner, kind, serviceId)) },
  }
}
