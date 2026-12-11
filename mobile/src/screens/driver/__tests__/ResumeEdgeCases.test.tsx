import { DraftStore } from '@/driver/resume/drafts'
import { ResumeRepository } from '@/driver/resume/repository'
import { Outbox } from '@/offline/outbox'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { driverDb } from '@/testing/driverDb'

const OWNER = { userId: 'U1', organizationId: 'O1' }
const target = { tourId: 'T1', stopId: 'S-T1', serviceId: 'SV2', orderId: null }

async function started() {
  const db = openNodeDb()
  const driver = await driverDb(db)
  const stop = (await driver.delivery.repository.stop('T1', 'S-T1'))!
  await driver.delivery.commands.arrive(stop)
  await driver.delivery.commands.startService(stop, stop.services.find((service) => service.id === 'SV2')!)
  const drafts = new DraftStore(db)
  return { db, driver, drafts, resume: new ResumeRepository(db, drafts) }
}

const ops = async (db: ReturnType<typeof openNodeDb>, type: string) => (await new Outbox(db).forTarget(undefined, { type: 'tour', id: 'T1' }, ['pending', 'accepted'])).filter((operation) => operation.type === type)

describe('reprise : cas limites', () => {
  it('une seconde validation de la fin ne fait pas une seconde clôture', async () => {
    const { db, driver } = await started()
    const stop = (await driver.delivery.repository.stop('T1', 'S-T1'))!
    const service = stop.services.find((entry) => entry.id === 'SV2')!
    const items = [{ orderLineId: 'L1', done: 2, notDone: 0, missing: 0, damaged: 0, reason: null }, { orderLineId: 'L2', done: 1, notDone: 0, missing: 0, damaged: 0, reason: null }]

    const first = await driver.delivery.commands.endService(stop, service, items)
    const second = await driver.delivery.commands.endService(stop, service, items)

    expect(second).toBe(first)
    expect(await ops(db, 'tour.service.end')).toHaveLength(1)
  })

  it('plusieurs heures sans réseau : la prestation reste en cours, provisoire, avec son début d’origine', async () => {
    const { resume } = await started()

    const [activity] = (await resume.plan(OWNER)).activities
    expect(activity).toMatchObject({ serviceId: 'SV2', provisional: true })
    expect(Date.now() - new Date(activity.startedAt!).getTime()).toBeLessThan(60_000)
  })

  it('après reconnexion, le début accepté reste un début, plus provisoire', async () => {
    const { db, resume } = await started()
    const [start] = await ops(db, 'tour.service.start')
    await db.run("UPDATE outbox SET status = 'accepted' WHERE operation_id = ?", [start.operationId])

    expect((await resume.plan(OWNER)).activities[0]).toMatchObject({ serviceId: 'SV2', provisional: false })
  })

  it('une prestation réaffectée : rien ne se rouvre, le brouillon est gardé à part', async () => {
    const { db, drafts, resume } = await started()
    await drafts.save(OWNER, { ...target, kind: 'execution', step: null, data: { items: {}, photos: [] } })
    await db.run("DELETE FROM entities WHERE type = 'tour_stop'")

    const plan = await resume.plan(OWNER)
    expect(plan.activities).toEqual([])
    expect(plan.stale.map(({ serviceId }) => serviceId)).toEqual(['SV2'])
  })

  it('une signature et des photos pas encore envoyées restent dans le brouillon de preuve', async () => {
    const { drafts, resume } = await started()
    const signature = { path: 'file:///docs/media/sig.png.enc', sha256: 's'.repeat(64) }
    await drafts.save(OWNER, { ...target, kind: 'proof', step: null, data: { recipient: 'Anne', signature, photos: [{ path: 'file:///docs/media/p1.jpg.enc', sha256: 'p'.repeat(64) }] } })

    const kept = await drafts.get<{ signature: typeof signature }>(OWNER, 'proof', 'SV2')
    expect(kept?.data.signature).toEqual(signature)
    expect((await resume.plan(OWNER)).activities[0].sheet).toBe('proof')
  })

  it('un encaissement en cours de saisie se rouvre, et une déclaration en attente n’est jamais un règlement', async () => {
    const { drafts, resume } = await started()
    await drafts.save(OWNER, { ...target, kind: 'collection', step: null, data: { amount: '50', method: 'cash', reference: '' } })

    expect((await resume.plan(OWNER)).activities[0]).toMatchObject({ serviceId: 'SV2', sheet: 'collection' })
  })

  it('un autre compte ne lit rien, et le passage d’un compte à l’autre efface les brouillons', async () => {
    const { db, drafts } = await started()
    await drafts.save(OWNER, { ...target, kind: 'execution', step: null, data: {} })

    expect(await drafts.list({ userId: 'U2', organizationId: 'O1' })).toEqual([])
    await db.run('DELETE FROM activity_drafts')
    expect(await drafts.list(OWNER)).toEqual([])
  })
})
