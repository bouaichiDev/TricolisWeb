import type { BootstrapPage, ChangesPage, EntityRows, MediaUpload, OutgoingOperation, PushResult, SyncTransport } from '@/offline/transport'
import { TransportError } from '@/offline/transport'

type Row = { id: string; version: number } & Record<string, unknown>

const encode = (id: string) => `k:${id}`
const decode = (token: string) => {
  if (!token.startsWith('k:')) throw new TransportError('invalid', 'HTTP 422')
  return token.slice(2)
}

/** Un colis tel que le sert `sync/bootstrap`, assez complet pour les écrans du stock. */
export const parcelRow = (id: string, version = 1): Row => ({
  id, version, barcode: `BC-${id}`, reference: `REF-${id}`, status: 'stored', locationId: 'L1', locationCode: 'A-01', updatedAt: '2026-11-03T08:00:00Z',
  order: { number: `CMD-${id}`, customer: { code: 'ikea', name: 'IKEA' } }, reception: { id: 'R1', displayNumber: 'IKEA-1' }, weight: 12.5, length: 60, width: 40, height: 30,
})

/**
 * Un faux serveur à pagination stable par clé, comme le contrat de la phase 10 :
 * le jeton ne dépend d'aucun état, une ligne ajoutée ou retirée entre deux pages ne
 * fait ni sauter ni répéter une autre ligne, ce qui arrive pendant le téléchargement
 * est rattrapé par `changes` depuis le curseur de la première page. Chaque ligne et
 * chaque pierre tombale portent le numéro de l'écriture qui les a faites : c'est le curseur.
 */
export class PagedServer implements SyncTransport {
  readonly rows = new Map<string, Row>()
  /** Les jetons effectivement servis (`null` : la première page), dans l'ordre. */
  readonly served: (string | null)[] = []
  readonly refused: (string | null)[] = []
  changesCalls = 0
  /** Lève avant de servir une page ; `pagesServed` : combien l'ont déjà été. */
  beforePage: ((after: string | null, pagesServed: number) => void) | null = null
  /** Appelé une page servie, avant que l'appareil ait la réponse. */
  afterPage: ((pagesServed: number) => void) | null = null
  /** Le débit du serveur : passé la limite dans la minute en cours, 429. */
  rateLimit: { perMinute: number; now: () => number } | null = null
  snapshots: EntityRows = { stockLocations: [{ id: 'L1', code: 'A-01', barcode: 'LOC-1' }] }
  referentials: BootstrapPage['referentials'] = { statuses: [], transitions: [], settings: {} }
  private readonly written = new Map<string, number>()
  private readonly tombstones: { id: string; at: number }[] = []
  private sorted: string[] | null = null
  private clock = 0
  private window = { minute: -1, calls: 0 }

  constructor(total: number, private readonly pageSize = 500) {
    for (let i = 0; i < total; i++) this.write(parcelRow(`P${String(i).padStart(7, '0')}`))
  }

  write(row: Row): void {
    if (!this.rows.has(row.id)) this.sorted = null
    this.rows.set(row.id, row)
    this.written.set(row.id, ++this.clock)
  }

  remove(id: string): void {
    this.forget(id)
    this.tombstones.push({ id, at: ++this.clock })
  }

  /** La ligne n'est plus servie, sans pierre tombale : partie ailleurs. Seul un téléchargement complet peut le voir. */
  forget(id: string): void {
    this.rows.delete(id)
    this.written.delete(id)
    this.sorted = null
  }

  /** Une version de plus de la ligne : l'écran doit finir par la montrer. */
  touch(id: string): void {
    const row = this.rows.get(id)
    if (row === undefined) throw new Error(`colis inconnu : ${id}`)
    this.write({ ...row, version: row.version + 1 })
  }

  async bootstrap(_scope: string, after?: string | null): Promise<BootstrapPage> {
    const token = after ?? null
    const from = token === null ? null : decode(token)
    this.limit(token)
    this.beforePage?.(token, this.served.length)
    this.sorted ??= [...this.rows.keys()].sort()
    const start = from === null ? 0 : this.firstAfter(from)
    const ids = this.sorted.slice(start, start + this.pageSize)
    const complete = start + this.pageSize >= this.sorted.length
    this.served.push(token)
    const page: BootstrapPage = {
      referentials: token === null ? this.referentials : null,
      entities: { packages: ids.map((id) => this.rows.get(id) as Row), ...(token === null ? this.snapshots : {}) },
      complete, next: complete ? null : encode(ids.at(-1) as string), cursor: `c${this.clock}`,
    }
    this.afterPage?.(this.served.length)
    return page
  }

  async changes(_scope: string, since: string): Promise<ChangesPage> {
    this.limit('changes')
    this.changesCalls++
    const from = Number(since.slice(1))
    if (!Number.isFinite(from)) throw new TransportError('invalid', 'HTTP 422')
    const packages = [...this.written].filter(([, at]) => at > from).map(([id]) => this.rows.get(id) as Row)
    return { upserts: { packages }, tombstones: this.tombstones.filter((entry) => entry.at > from).map(({ id }) => ({ type: 'package', id })), cursor: `c${this.clock}` }
  }

  async push(operations: OutgoingOperation[]): Promise<PushResult[]> {
    return operations.map(({ operationId }) => ({ operationId, result: 'accepted' }))
  }

  async uploadMedia({ sha256 }: MediaUpload): Promise<{ documentId: string }> {
    return { documentId: `doc-${sha256}` }
  }

  /** Les identifiants triés, l'état que l'appareil doit finir par refléter. */
  ids(): string[] {
    return [...this.rows.keys()].sort()
  }

  private firstAfter(id: string): number {
    const ids = this.sorted as string[]
    let low = 0
    let high = ids.length
    while (low < high) {
      const middle = (low + high) >> 1
      if (ids[middle] <= id) low = middle + 1
      else high = middle
    }
    return low
  }

  private limit(call: string | null): void {
    if (this.rateLimit === null) return
    const minute = Math.floor(this.rateLimit.now() / 60_000)
    if (minute !== this.window.minute) this.window = { minute, calls: 0 }
    if (++this.window.calls <= this.rateLimit.perMinute) return
    this.refused.push(call)
    throw new TransportError('server', 'HTTP 429', 'rate_limited')
  }
}
