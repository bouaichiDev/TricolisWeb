type Schedule = (work: () => void, ms: number) => () => void

/**
 * Regroupe des demandes rapprochées : le travail part quand elles s'espacent de
 * `waitMs`, et au plus tard `maxWaitMs` après la première. Des scans en continu ne
 * repoussent donc pas l'envoi sans fin.
 */
export class Debounce {
  private cancelTimer: (() => void) | null = null
  private since: number | null = null

  constructor(private readonly schedule: Schedule, private readonly now: () => number, private readonly waitMs: number, private readonly maxWaitMs: number) {}

  get pending(): boolean {
    return this.cancelTimer !== null
  }

  request(work: () => void): void {
    const now = this.now()
    this.since ??= now
    this.cancelTimer?.()
    this.cancelTimer = this.schedule(() => {
      this.cancel()
      work()
    }, Math.min(this.waitMs, Math.max(0, this.since + this.maxWaitMs - now)))
  }

  cancel(): void {
    this.cancelTimer?.()
    this.cancelTimer = null
    this.since = null
  }
}
