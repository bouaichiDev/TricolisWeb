import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { DEFAULT_MEDIA_RETRY } from '@/offline/mediaBackoff'
import { MediaStore } from '@/offline/media'
import { migrate } from '@/offline/migrations'
import { Outbox } from '@/offline/outbox'
import { MEDIA_ISSUE_AFTER } from '@/offline/outboxHolds'
import { OutboxIssues } from '@/offline/outboxIssues'
import { SyncEngine } from '@/offline/syncEngine'
import { openNodeDb } from '@/offline/testing/nodeDb'
import type { SyncTransport } from '@/offline/transport'
import { TransportError } from '@/offline/transport'
import { engineFixture, fakeTransport, SHA } from '@/testing/engineFixture'

const HOUR = 3_600_000
const timeout = () => new TransportError('network', 'Le serveur ne répond pas.', 'timeout')

async function stuckPhoto() {
  const clock = { now: new Date('2026-11-03T08:00:00.000Z') }
  const context = await engineFixture(() => clock.now)
  const id = await context.outbox.enqueue(undefined, { type: 'tour.stop.proof', target: { type: 'tour', id: 'T1' }, payload: {} })
  await context.media.add(undefined, { sha256: SHA(1), path: 'file:///p1.jpg', operationId: id })
  const deleted: string[] = []
  const documents: string[] = []
  const state = { broken: true, attempts: 0 }
  const pass = new SyncEngine({
    db: context.db, scopes: () => [], now: () => clock.now, random: () => 0.5, deleteFile: async (path) => { deleted.push(path) },
    transport: fakeTransport({
      uploadMedia: async () => {
        state.attempts++
        if (state.broken) throw timeout()
        documents.push('DOC-1')
        return { documentId: 'DOC-1' }
      },
    }),
  })
  const advance = (ms: number) => { clock.now = new Date(clock.now.getTime() + ms) }
  const row = () => context.db.first<{ failures: number; next_attempt_at: string | null; status: string }>('SELECT failures, next_attempt_at, status FROM media WHERE sha256 = ?', [SHA(1)])
  const failTimes = async (times: number) => {
    for (let i = 0; i < times; i++) {
      await pass.run()
      advance(DEFAULT_MEDIA_RETRY.capMs)
    }
  }
  return { ...context, id, clock, pass, advance, row, failTimes, deleted, documents, state }
}

describe('une photo qui n’arrive jamais à partir', () => {
  it('après des échecs répétés : visible, message clair, fichier gardé, prochain essai annoncé', async () => {
    const { issues, id, failTimes, pass, deleted } = await stuckPhoto()

    await failTimes(MEDIA_ISSUE_AFTER - 1)
    expect(await issues.list()).toEqual([])
    expect(await issues.stuck()).toBe(0)

    await pass.run()
    const [issue] = await issues.list()
    expect(issue).toMatchObject({ operationId: id, status: 'pending', code: 'media_failed', media: [{ sha256: SHA(1), path: 'file:///p1.jpg', status: 'pending' }], dismissible: false, resendable: false })
    expect(issue.message).toContain('reste sur l’appareil')
    expect(issue.retryAt).not.toBeNull()
    expect(deleted).toEqual([])
    expect(await issues.stuck()).toBe(1)
  })

  it('reprise manuelle : remet le délai à zéro, part aussitôt, double appui sans doublon, même document', async () => {
    const { issues, outbox, media, id, failTimes, pass, row, documents, state } = await stuckPhoto()
    await failTimes(MEDIA_ISSUE_AFTER)
    const before = state.attempts

    await issues.retryNow(id)
    await issues.retryNow(id)
    expect(await row()).toMatchObject({ failures: 0, next_attempt_at: null })
    expect(await issues.list()).toEqual([])
    expect(await media.pending()).toHaveLength(1)

    state.broken = false
    expect(await pass.run()).toMatchObject({ accepted: 1, error: null })
    expect(state.attempts).toBe(before + 1)
    expect(documents).toEqual(['DOC-1'])
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 1 })
  })

  it('une reprise manuelle encore en échec reprend le délai depuis le début', async () => {
    const { issues, id, failTimes, pass, row, clock } = await stuckPhoto()
    await failTimes(MEDIA_ISSUE_AFTER)

    await issues.retryNow(id)
    await pass.run()

    expect(await row()).toMatchObject({ failures: 1, next_attempt_at: new Date(clock.now.getTime() + DEFAULT_MEDIA_RETRY.baseMs).toISOString() })
  })

  it('abandon après des jours : à renvoyer à la main, le fichier reste, le renvoi repart de zéro', async () => {
    const { db, issues, media, outbox, id, pass, advance, row, deleted, state } = await stuckPhoto()
    for (let hour = 0; hour < 8 * 24; hour += 2) {
      await pass.run()
      advance(2 * HOUR)
    }

    expect(await db.first("SELECT status, json_extract(result, '$.code') AS code FROM outbox WHERE operation_id = ?", [id])).toEqual({ status: 'rejected', code: 'too_many_retries' })
    const [issue] = await issues.list()
    expect(issue).toMatchObject({ operationId: id, status: 'rejected', resendable: true, dismissible: false, media: [{ sha256: SHA(1), status: 'pending' }] })
    expect(issue.message).toContain('reste sur l’appareil')
    expect(deleted).toEqual([])

    const fresh = await issues.resend(id)
    expect(await row()).toMatchObject({ failures: 0, next_attempt_at: null })
    expect((await media.pending()).map((entry) => entry.operationId)).toEqual([fresh])
    state.broken = false
    await pass.run()
    expect(await outbox.counts()).toMatchObject({ pending: 0, accepted: 1, resolved: 1 })
    expect(deleted).toEqual(['file:///p1.jpg'])
  })

  it('un même fichier repris par une nouvelle opération repart sans délai', async () => {
    const { outbox, media, row, pass } = await stuckPhoto()
    await pass.run()
    expect((await row())?.failures).toBe(1)

    const again = await outbox.enqueue(undefined, { type: 'tour.stop.proof', target: { type: 'tour', id: 'T1' }, payload: {} })
    await media.add(undefined, { sha256: SHA(1), path: 'file:///p1.jpg', operationId: again })

    expect(await row()).toMatchObject({ failures: 0, next_attempt_at: null })
  })
})

describe('redémarrage en plein délai', () => {
  it('le délai survit à l’application : rien n’est retenté avant l’heure', async () => {
    const file = join(mkdtempSync(join(tmpdir(), 'tricolis-media-')), 'device.db')
    const clock = { now: new Date('2026-11-03T08:00:00.000Z') }
    let tried = 0
    const transport: SyncTransport = fakeTransport({ uploadMedia: async () => { tried++; throw timeout() } })
    const open = async () => {
      const db = openNodeDb(file)
      await migrate(db)
      return { db, engine: new SyncEngine({ db, scopes: () => [], now: () => clock.now, random: () => 0.5, transport }) }
    }
    const first = await open()
    const id = await new Outbox(first.db).enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
    await new MediaStore(first.db).add(undefined, { sha256: SHA(1), path: 'p', operationId: id })
    await first.engine.run()
    await first.engine.run()
    expect(tried).toBe(1)
    first.db.close()

    const second = await open()
    await second.engine.run()
    expect(tried).toBe(1)
    expect(await new OutboxIssues(second.db).stuck()).toBe(0)

    clock.now = new Date(clock.now.getTime() + DEFAULT_MEDIA_RETRY.baseMs + 1)
    await second.engine.run()
    expect(tried).toBe(2)
    second.db.close()
  })
})
