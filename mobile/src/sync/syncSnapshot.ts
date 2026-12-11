import type { JournalEntry, OutboxStatus } from '@/offline/outbox'
import type { SyncReport } from '@/offline/syncEngine'

/** Ce que le `SyncRunner` publie aux écrans. */
export interface SyncSnapshot {
  running: boolean
  counts: Record<OutboxStatus, number>
  /** Opérations en attente à traiter malgré tout : à l'écart, ou retenues par un fichier qui ne part pas. */
  stuck: number
  journal: JournalEntry[]
  lastReport: SyncReport | null
  lastSyncAt: string | null
  /** Le dernier essai de joindre le serveur, réussi ou non. */
  lastAttemptAt: string | null
  retryInMs: number | null
}
