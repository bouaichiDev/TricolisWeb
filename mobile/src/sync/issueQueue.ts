import type { Issue } from '@/offline/outboxIssues'

interface IssueSource {
  list(): Promise<Issue[]>
  dismiss(operationId: string): Promise<void>
  resend(operationId: string): Promise<string>
  retryNow(operationId: string): Promise<void>
}

interface Store {
  get<T>(key: string): Promise<T | null>
  set(key: string, value: unknown): Promise<void>
}

export interface QueuedIssue extends Issue {
  /** L'agent l'a gardée pour plus tard : elle reste là, après les autres. */
  deferred: boolean
}

const DEFERRED = 'issues.deferred'

/** L'écran « à traiter » : les opérations à trancher, et celles que l'agent garde pour plus tard (rien n'est perdu ni envoyé). */
export class IssueQueue {
  constructor(private readonly issues: IssueSource, private readonly settings: Store) {}

  async list(): Promise<QueuedIssue[]> {
    const deferred = new Set((await this.settings.get<string[]>(DEFERRED)) ?? [])
    const issues = (await this.issues.list()).map((issue) => ({ ...issue, deferred: deferred.has(issue.operationId) }))
    return [...issues.filter((issue) => !issue.deferred), ...issues.filter((issue) => issue.deferred)]
  }

  async defer(operationId: string): Promise<void> {
    const known = new Set((await this.issues.list()).map((issue) => issue.operationId))
    const deferred = ((await this.settings.get<string[]>(DEFERRED)) ?? []).filter((id) => known.has(id))
    await this.settings.set(DEFERRED, [...new Set([...deferred, operationId])])
  }

  dismiss(operationId: string): Promise<void> {
    return this.issues.dismiss(operationId)
  }

  resend(operationId: string): Promise<string> {
    return this.issues.resend(operationId)
  }

  retryNow(operationId: string): Promise<void> {
    return this.issues.retryNow(operationId)
  }
}
