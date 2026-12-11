import type { BootstrapPage, ChangesPage, EntityRows, OutgoingOperation, PushResult, SyncTransport } from '../transport'
import { TransportError } from '../transport'

const SNAPSHOT_KEYS = ['stockLocations', 'tours', 'tourPackages', 'tourStops', 'tourReturns', 'driverActivities', 'truckRestitutions']

type Failure = 'network' | 'auth' | 'revoked' | 'invalid' | 'scope' | 'server' | 'upgrade'

/**
 * Un faux serveur qui respecte le protocole : un `operationId` n'est appliqué
 * qu'une fois (le renvoi rend la réponse gardée) ; une dépendance inconnue
 * fait attendre (`retry dependency_pending`) et retient la suite du lot
 * (`held`), une dépendance refusée fait rejeter, `waitsFor` n'attend qu'une
 * réponse enregistrée, quelle qu'elle soit ; les curseurs avancent. Des pannes
 * se programment : réponse perdue après application (`partialCommit` : seulement
 * les n premières appliquées), réseau coupé, jeton expiré, conflit forcé, refus
 * métier forcé, décision métier (`judge`). `catalog` : ce que sert un téléchargement
 * par périmètre, plusieurs appareils pouvant partager le serveur.
 */
export class FakeServer implements SyncTransport {
  readonly applied: OutgoingOperation[] = []
  readonly journal = new Map<string, PushResult>()
  entities: EntityRows = {}
  tombstones: { type: string; id: string }[] = []
  pushCalls = 0
  failNext: 'lose-response' | Failure | null = null
  /** Applique les n premières opérations du prochain lot, puis la réponse se perd. */
  partialCommit: number | null = null
  /** Une décision métier ; `null` : acceptée. */
  judge: ((operation: OutgoingOperation) => Omit<PushResult, 'operationId'> | null) | null = null
  /** Ce que sert un téléchargement, par périmètre (et, sans `etag`, `changes`). */
  readonly catalog = new Map<string, EntityRows>()
  /** Des pages à servir au prochain téléchargement ; `failBootstrapPage` y coupe le réseau. */
  bootstrapPages: EntityRows[] | null = null
  failBootstrapPage: number | null = null
  bootstrapCalls = 0
  readonly resyncRequired = new Set<string>()
  snapshotEtag: string | null = null
  readonly changesCalls: { scope: string; since: string; etag: string | null }[] = []
  /** Toute opération part en `retry` : la file reste en attente. */
  refuseAll = false
  /** Combien de fois chaque média a réellement été reçu. */
  readonly mediaUploads = new Map<string, number>()
  conflictFor = new Set<string>()
  /** Refusées par le serveur, réponse enregistrée (`invalid`). */
  rejectFor = new Set<string>()
  /** Un lot qui contient l'une de ces opérations est refusé en bloc (422). */
  invalidFor = new Set<string>()
  settings: Record<string, unknown> = {}
  /** Médias reçus, par empreinte ; `failMedia` coupe le réseau à l'envoi d'un média. */
  readonly media = new Map<string, string>()
  failMedia = false
  /** Empreintes dont l'envoi est refusé tel quel (422). */
  refuseMedia = new Set<string>()
  operationsSeenWithoutMedia: string[] = []
  private clock = 0

  async push(operations: OutgoingOperation[]): Promise<PushResult[]> {
    this.pushCalls++
    this.fail('network', 'auth', 'revoked', 'server', 'upgrade')
    if (operations.some((op) => this.invalidFor.has(op.operationId))) throw new TransportError('invalid', 'HTTP 422')
    if (this.refuseAll) return operations.map((op) => ({ operationId: op.operationId, result: 'retry', code: 'server_error' }))
    const committed = this.partialCommit === null ? operations : operations.slice(0, this.partialCommit)
    operations.filter((op) => typeof op.payload.mediaSha256 === 'string' && !this.media.has(op.payload.mediaSha256))
      .forEach((op) => this.operationsSeenWithoutMedia.push(op.operationId))
    const accepted = new Set<string>()
    let held = false
    const results = committed.map((op): PushResult => {
      if (held) return { operationId: op.operationId, result: 'retry', code: 'held' }
      const known = this.journal.get(op.operationId)
      if (known) return known
      const outcomes = op.dependsOn.map((id) => (accepted.has(id) ? 'accepted' : this.journal.get(id)?.result))
      if (outcomes.includes(undefined) || (op.waitsFor ?? []).some((id) => !this.journal.has(id))) {
        held = true
        return { operationId: op.operationId, result: 'retry', code: 'dependency_pending' }
      }
      const judged = this.judge?.(op) ?? null
      const result: PushResult = outcomes.some((outcome) => outcome !== 'accepted')
        ? { operationId: op.operationId, result: 'rejected', code: 'dependency_failed' }
        : this.rejectFor.has(op.operationId)
          ? { operationId: op.operationId, result: 'rejected', code: 'invalid', message: 'Refusée par le serveur.' }
          : this.conflictFor.has(op.operationId)
            ? { operationId: op.operationId, result: 'conflict', code: 'conflict', current: { version: 9 } }
            : judged !== null ? { ...judged, operationId: op.operationId } : { operationId: op.operationId, result: 'accepted', version: 2 }
      if (result.result === 'accepted') {
        accepted.add(op.operationId)
        this.applied.push(op)
      }
      this.journal.set(op.operationId, result)
      return result
    })

    if (this.partialCommit !== null) {
      this.partialCommit = null
      throw new TransportError('network', 'coupure au milieu du lot : réponse perdue')
    }
    if (this.failNext === 'lose-response') {
      this.failNext = null
      throw new TransportError('network', 'réponse perdue')
    }

    return results
  }

  async uploadMedia(upload: { sha256: string }): Promise<{ documentId: string }> {
    if (this.failMedia) throw new TransportError('network', 'coupure pendant l’envoi')
    if (this.refuseMedia.has(upload.sha256)) throw new TransportError('invalid', 'HTTP 422')
    this.mediaUploads.set(upload.sha256, (this.mediaUploads.get(upload.sha256) ?? 0) + 1)
    if (!this.media.has(upload.sha256)) this.media.set(upload.sha256, `DOC-${this.media.size + 1}`)
    return { documentId: this.media.get(upload.sha256) as string }
  }

  async bootstrap(scope: string, after?: string | null): Promise<BootstrapPage> {
    this.fail('network', 'auth', 'revoked', 'scope', 'server', 'upgrade')
    const index = after ? Number(after) : 0
    if (index === 0) this.bootstrapCalls++
    if (this.failBootstrapPage === index) {
      this.failBootstrapPage = null
      throw new TransportError('network', 'coupure pendant le téléchargement')
    }
    const pages = this.bootstrapPages ?? [{ ...this.catalog.get(scope), ...this.entities }]
    const complete = index >= pages.length - 1
    if (complete) {
      this.bootstrapPages = null
      this.resyncRequired.delete(scope)
    }
    return { referentials: this.referentials(), entities: pages[index], complete, next: complete ? null : String(index + 1), cursor: this.tick() }
  }

  async changes(scope: string, since: string, etag?: string | null): Promise<ChangesPage> {
    this.changesCalls.push({ scope, since, etag: etag ?? null })
    if (this.resyncRequired.has(scope)) throw new TransportError('resync', 'curseur trop ancien')
    this.fail('network', 'auth', 'revoked', 'invalid', 'scope', 'server', 'upgrade')
    const unchanged = this.snapshotEtag !== null && etag === this.snapshotEtag
    const catalog = Object.fromEntries(Object.entries(this.catalog.get(scope) ?? {}).filter(([key]) => this.snapshotEtag !== null && !unchanged && SNAPSHOT_KEYS.includes(key)))
    const page = {
      referentials: this.referentials(), upserts: { ...catalog, ...this.entities }, tombstones: this.tombstones, cursor: this.tick(),
      ...(this.snapshotEtag === null ? {} : { etag: this.snapshotEtag, snapshotsUnchanged: unchanged }),
    }
    this.entities = {}
    this.tombstones = []
    return page
  }

  private referentials() {
    return { statuses: [{ source: 'reception', code: 'expected', label: 'Attendue', position: 10, requiresReason: false }], transitions: [], settings: this.settings }
  }

  private tick(): string {
    this.clock++
    return `cursor-${this.clock}`
  }

  private fail(...kinds: Failure[]): void {
    const kind = this.failNext
    if (kind !== null && kind !== 'lose-response' && kinds.includes(kind)) {
      this.failNext = null
      throw new TransportError(kind)
    }
  }
}
