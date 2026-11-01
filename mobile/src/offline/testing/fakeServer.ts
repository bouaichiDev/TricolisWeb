import type { BootstrapPage, ChangesPage, EntityRows, OutgoingOperation, PushResult, SyncTransport } from '../transport'
import { TransportError } from '../transport'

/**
 * Un faux serveur qui respecte le protocole : un `operationId` n'est appliqué
 * qu'une fois (le renvoi rend la réponse gardée) ; une dépendance inconnue
 * fait attendre (`retry dependency_pending`) et retient la suite du lot
 * (`held`), une dépendance refusée fait rejeter, `waitsFor` n'attend qu'une
 * réponse enregistrée, quelle qu'elle soit ; les curseurs avancent. Des pannes
 * se programment : réponse perdue après application, réseau coupé, jeton expiré,
 * conflit forcé, refus métier forcé.
 */
export class FakeServer implements SyncTransport {
  readonly applied: OutgoingOperation[] = []
  readonly journal = new Map<string, PushResult>()
  entities: EntityRows = {}
  tombstones: { type: string; id: string }[] = []
  pushCalls = 0
  failNext: 'network' | 'lose-response' | 'auth' | 'revoked' | 'invalid' | null = null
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
    this.fail('network', 'auth', 'revoked')
    if (operations.some((op) => this.invalidFor.has(op.operationId))) throw new TransportError('invalid', 'HTTP 422')
    operations.filter((op) => typeof op.payload.mediaSha256 === 'string' && !this.media.has(op.payload.mediaSha256))
      .forEach((op) => this.operationsSeenWithoutMedia.push(op.operationId))
    const accepted = new Set<string>()
    let held = false
    const results = operations.map((op): PushResult => {
      if (held) return { operationId: op.operationId, result: 'retry', code: 'held' }
      const known = this.journal.get(op.operationId)
      if (known) return known
      const outcomes = op.dependsOn.map((id) => (accepted.has(id) ? 'accepted' : this.journal.get(id)?.result))
      if (outcomes.includes(undefined) || (op.waitsFor ?? []).some((id) => !this.journal.has(id))) {
        held = true
        return { operationId: op.operationId, result: 'retry', code: 'dependency_pending' }
      }
      const result: PushResult = outcomes.some((outcome) => outcome !== 'accepted')
        ? { operationId: op.operationId, result: 'rejected', code: 'dependency_failed' }
        : this.rejectFor.has(op.operationId)
          ? { operationId: op.operationId, result: 'rejected', code: 'invalid', message: 'Refusée par le serveur.' }
          : this.conflictFor.has(op.operationId)
            ? { operationId: op.operationId, result: 'conflict', code: 'conflict', current: { version: 9 } }
            : { operationId: op.operationId, result: 'accepted', version: 2 }
      if (result.result === 'accepted') {
        accepted.add(op.operationId)
        this.applied.push(op)
      }
      this.journal.set(op.operationId, result)
      return result
    })

    if (this.failNext === 'lose-response') {
      this.failNext = null
      throw new TransportError('network', 'réponse perdue')
    }

    return results
  }

  async uploadMedia(upload: { sha256: string }): Promise<{ documentId: string }> {
    if (this.failMedia) throw new TransportError('network', 'coupure pendant l’envoi')
    if (this.refuseMedia.has(upload.sha256)) throw new TransportError('invalid', 'HTTP 422')
    if (!this.media.has(upload.sha256)) this.media.set(upload.sha256, `DOC-${this.media.size + 1}`)
    return { documentId: this.media.get(upload.sha256) as string }
  }

  async bootstrap(_scope: string, _after?: string | null): Promise<BootstrapPage> {
    this.fail('network', 'auth', 'revoked')
    return {
      referentials: this.referentials(),
      entities: this.entities, complete: true, next: null, cursor: this.tick(),
    }
  }

  async changes(_scope: string, _since: string): Promise<ChangesPage> {
    this.fail('network', 'auth', 'revoked', 'invalid')
    const page = { referentials: this.referentials(), upserts: this.entities, tombstones: this.tombstones, cursor: this.tick() }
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

  private fail(...kinds: ('network' | 'auth' | 'revoked' | 'invalid')[]): void {
    const kind = this.failNext
    if (kind !== null && kind !== 'lose-response' && kinds.includes(kind)) {
      this.failNext = null
      throw new TransportError(kind)
    }
  }
}
