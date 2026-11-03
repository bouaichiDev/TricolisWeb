import { act, fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { MediaStore } from '@/offline/media'
import { migrate } from '@/offline/migrations'
import { MAX_RETRIES, Outbox } from '@/offline/outbox'
import { OutboxIssues } from '@/offline/outboxIssues'
import { Settings } from '@/offline/settings'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { IssueQueue } from '@/sync/issueQueue'
import { fakeServices } from '@/testing/fakeServices'

import { IssuesScreen } from '../IssuesScreen'

const LOAD = { type: 'tour.package.load', target: { type: 'tour', id: 'T1' }, payload: { tourId: 'T1', servicePackageId: 'OSP1', status: 'loaded' } }

const referentials = {
  statuses: [{ source: 'order_service_package', code: 'pending', label: 'À préparer', position: 1, requiresReason: false }, { source: 'order_service_package', code: 'loaded', label: 'Chargé', position: 2, requiresReason: false }],
  transitions: [], settings: {},
}

async function fixture(openProof?: Parameters<typeof fakeServices>[0] extends infer O ? O extends { openProof?: infer P } ? P : never : never) {
  const db = openNodeDb()
  await migrate(db)
  const cache = new EntityCache(db)
  await db.transaction((tx) => cache.applyRows(tx, {
    tours: [{ id: 'T1', number: 'T-MOI' }],
    tourPackages: [{ id: 'OSP1', tourId: 'T1', package: { barcode: 'B-1' }, order: { number: 'CMD-1', customer: { name: 'IKEA' } } }],
  }, 'driver'))
  const outbox = new Outbox(db)
  const fake = fakeServices({ issues: new IssueQueue(new OutboxIssues(db), new Settings(db)), referentials, openProof })
  return { db, outbox, media: new MediaStore(db), fake }
}

const show = async (fake: ReturnType<typeof fakeServices>) => render(<AppProvider services={fake.services}><IssuesScreen /></AppProvider>)

describe('écran « à traiter »', () => {
  it('rien à traiter : le dit', async () => {
    const { fake } = await fixture()
    await show(fake)

    expect(await screen.findByTestId('issues-empty')).toBeOnTheScreen()
  })

  it('montre le colis, la tournée, le refus, la valeur du serveur et celle de l’appareil, en clair', async () => {
    const { outbox, fake } = await fixture()
    const id = await outbox.enqueue(undefined, LOAD)
    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Ce colis n’est pas prêt.', current: { preparation: 'pending' } }])

    await show(fake)

    expect(await screen.findByText('Chargement d’un colis · Conflit')).toBeOnTheScreen()
    expect(screen.getByTestId(`issue-subject-${id}`)).toHaveTextContent('Colis B-1 · Commande CMD-1 · IKEA · Tournée T-MOI')
    expect(screen.getByText('Ce colis n’est pas prêt.')).toBeOnTheScreen()
    expect(screen.getByTestId(`issue-server-${id}`)).toHaveTextContent('Sur le serveur : État À préparer')
    expect(screen.getByTestId(`issue-local-${id}`)).toHaveTextContent('Sur l’appareil : État Chargé')
  })

  it('garder la valeur du serveur la retire de la liste', async () => {
    const { outbox, fake } = await fixture()
    const id = await outbox.enqueue(undefined, LOAD)
    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict' }])
    await show(fake)

    await fireEvent.press(await screen.findByTestId(`issue-keep-${id}`))

    expect(await screen.findByTestId('issues-empty')).toBeOnTheScreen()
    expect(await outbox.counts()).toMatchObject({ conflict: 0, resolved: 1 })
  })

  it('renvoyer écrit une nouvelle opération', async () => {
    const { outbox, fake } = await fixture()
    const id = await outbox.enqueue(undefined, LOAD)
    await outbox.record([{ operationId: id, result: 'rejected', code: 'too_many_retries', message: 'Refusée après trop de tentatives.' }])
    await show(fake)

    await fireEvent.press(await screen.findByTestId(`issue-resend-${id}`))

    expect(await screen.findByTestId('issues-empty')).toBeOnTheScreen()
    expect(await outbox.counts()).toMatchObject({ pending: 1, rejected: 0 })
  })

  it('garder pour plus tard la laisse là, marquée, sans l’envoyer', async () => {
    const { outbox, fake } = await fixture()
    const id = await outbox.enqueue(undefined, LOAD)
    await outbox.record([{ operationId: id, result: 'rejected', code: 'invalid' }])
    await show(fake)

    await fireEvent.press(await screen.findByTestId(`issue-later-${id}`))

    expect(await screen.findByTestId(`issue-deferred-${id}`)).toBeOnTheScreen()
    expect(await outbox.counts()).toMatchObject({ pending: 0, rejected: 1 })
  })

  it('une opération à l’écart se relance à la main', async () => {
    const { outbox, fake } = await fixture()
    const id = await outbox.enqueue(undefined, LOAD)
    for (let i = 0; i < MAX_RETRIES; i++) await outbox.record([{ operationId: id, result: 'retry', code: 'server_error', message: 'Réessayez plus tard.' }])
    await show(fake)

    await fireEvent.press(await screen.findByTestId(`issue-retry-${id}`))

    expect(await screen.findByTestId('issues-empty')).toBeOnTheScreen()
    expect(await outbox.nextBatch(5)).toHaveLength(1)
  })

  it('une preuve refusée reste lisible : destinataire et fichiers visibles, pas de bouton pour l’effacer ; la copie s’efface à la fermeture', async () => {
    const released: string[] = []
    const { outbox, media, fake } = await fixture(async (path) => ({ uri: `file:///cache/${path}.jpg`, release: async () => { released.push(path) } }))
    const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', target: { type: 'tour', id: 'T1' }, payload: { tourId: 'T1', recipientName: 'Anne Dupont' } })
    await media.add(undefined, { sha256: 'sig', path: 'sig.enc', operationId: id })
    await outbox.record([{ operationId: id, result: 'rejected', code: 'not_found', message: 'Tournée introuvable.' }])
    await show(fake)

    expect(await screen.findByTestId(`issue-local-${id}`)).toHaveTextContent('Sur l’appareil : Destinataire Anne Dupont')
    expect(screen.getByTestId(`issue-files-${id}`)).toHaveTextContent('1 fichier conservé sur l’appareil')
    expect(screen.queryByTestId(`issue-keep-${id}`)).toBeNull()

    await fireEvent.press(screen.getByTestId(`issue-view-${id}-0`))
    expect(await screen.findByTestId('proof-image')).toHaveProp('source', { uri: 'file:///cache/sig.enc.jpg' })

    await fireEvent.press(screen.getByTestId('proof-close'))
    await act(async () => { await Promise.resolve() })
    expect(released).toEqual(['sig.enc'])
  })

  it('un fichier impossible à ouvrir : le dit, sans plantage', async () => {
    const { outbox, media, fake } = await fixture(async () => { throw new Error('GCM tag mismatch') })
    const id = await outbox.enqueue(undefined, { type: 'tour.stop.proof', payload: {} })
    await media.add(undefined, { sha256: 'sig', path: 'sig.enc', operationId: id })
    await outbox.record([{ operationId: id, result: 'rejected', code: 'media_unreadable' }])
    await show(fake)

    await fireEvent.press(await screen.findByTestId(`issue-view-${id}-0`))

    expect(await screen.findByTestId('proof-unreadable')).toBeOnTheScreen()
  })

  it('n’affiche que le début d’une très longue liste (virtualisée), sans ScrollView autour', async () => {
    const { outbox, db, fake } = await fixture()
    const ids: string[] = []
    for (let i = 0; i < 300; i++) ids.push(await outbox.enqueue(undefined, LOAD))
    await db.run("UPDATE outbox SET status = 'rejected'")
    const errors = jest.spyOn(console, 'error').mockImplementation(() => undefined)

    await show(fake)

    await screen.findByTestId(`issue-${ids[299]}`)
    expect(screen.queryByTestId(`issue-${ids[0]}`)).toBeNull()
    expect(errors.mock.calls.flat().join(' ')).not.toContain('VirtualizedLists should never be nested')
    errors.mockRestore()
  })
})
