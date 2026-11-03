import { EntityCache } from '@/offline/cache'
import { MediaStore } from '@/offline/media'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { OutboxIssues } from '@/offline/outboxIssues'
import { openNodeDb } from '@/offline/testing/nodeDb'
import type { PushResult, SyncTransport } from '@/offline/transport'

export const SHA = (n: number) => String(n).padStart(64, 'a')

/** Une base migrée et ce qui la lit, pour les scénarios du moteur. */
export async function engineFixture(now?: () => Date) {
  const db = openNodeDb()
  await migrate(db)
  return { db, outbox: new Outbox(db, now), media: new MediaStore(db), issues: new OutboxIssues(db, now), cache: new EntityCache(db) }
}

export const accept = (operations: { operationId: string }[]): PushResult[] => operations.map(({ operationId }) => ({ operationId, result: 'accepted' }))

/** Un serveur qui accepte tout, sauf ce que le scénario remplace. */
export function fakeTransport(overrides: Partial<SyncTransport>): SyncTransport {
  return {
    push: async (operations) => accept(operations),
    uploadMedia: async ({ sha256 }) => ({ documentId: `doc-${sha256}` }),
    bootstrap: async () => ({ entities: {}, referentials: null, cursor: 'c', next: null, complete: true }),
    changes: async () => ({ upserts: {}, tombstones: [], cursor: 'c' }),
    ...overrides,
  } as SyncTransport
}
