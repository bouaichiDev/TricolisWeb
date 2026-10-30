import type { BootstrapPage, ChangesPage, EntityRows, OutgoingOperation, PushResult, SyncTransport } from '../transport'
import { TransportError } from '../transport'

/**
 * Un faux serveur qui respecte le protocole : un `operationId` n'est appliqué
 * qu'une fois (le renvoi rend la réponse gardée), les dépendances sont
 * vérifiées, les curseurs avancent. Des pannes se programment : réponse perdue
 * après application, réseau coupé, jeton expiré, conflit forcé.
 */
export class FakeServer implements SyncTransport {
  readonly applied: OutgoingOperation[] = []
  readonly journal = new Map<string, PushResult>()
  entities: EntityRows = {}
  tombstones: { type: string; id: string }[] = []
  pushCalls = 0
  failNext: 'network' | 'lose-response' | 'auth' | 'revoked' | null = null
  conflictFor = new Set<string>()
  private clock = 0

  async push(operations: OutgoingOperation[]): Promise<PushResult[]> {
    this.pushCalls++
    this.fail('network', 'auth', 'revoked')
    const accepted = new Set<string>()
    const results = operations.map((op) => {
      const known = this.journal.get(op.operationId)
      if (known) return known
      const dependsOk = op.dependsOn.every((id) => accepted.has(id) || this.journal.get(id)?.result === 'accepted')
      const result: PushResult = !dependsOk
        ? { operationId: op.operationId, result: 'rejected', code: 'dependency_failed' }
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

  async bootstrap(_scope: string, _after?: string | null): Promise<BootstrapPage> {
    this.fail('network', 'auth', 'revoked')
    return {
      referentials: { statuses: [{ source: 'reception', code: 'expected', label: 'Attendue', position: 10, requiresReason: false }], transitions: [], settings: {} },
      entities: this.entities, complete: true, next: null, cursor: this.tick(),
    }
  }

  async changes(_scope: string, _since: string): Promise<ChangesPage> {
    this.fail('network', 'auth', 'revoked')
    const page = { upserts: this.entities, tombstones: this.tombstones, cursor: this.tick() }
    this.entities = {}
    this.tombstones = []
    return page
  }

  private tick(): string {
    this.clock++
    return `cursor-${this.clock}`
  }

  private fail(...kinds: ('network' | 'auth' | 'revoked')[]): void {
    const kind = this.failNext
    if (kind !== null && kind !== 'lose-response' && kinds.includes(kind)) {
      this.failNext = null
      throw new TransportError(kind)
    }
  }
}
