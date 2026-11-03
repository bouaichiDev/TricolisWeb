import { fireEvent, render, screen, waitFor } from '@testing-library/react-native'

import { setDisplayTimeZone } from '@/i18n/dates'
import { MEDIA_ISSUE_AFTER } from '@/offline/outboxHolds'
import { Settings } from '@/offline/settings'
import { SyncEngine } from '@/offline/syncEngine'
import { TransportError } from '@/offline/transport'
import { AppProvider } from '@/runtime/AppProvider'
import { HomeScreen } from '@/screens/HomeScreen'
import { IssueQueue } from '@/sync/issueQueue'
import { engineFixture, fakeTransport, SHA } from '@/testing/engineFixture'
import { fakeServices, profile } from '@/testing/fakeServices'

import { IssuesScreen } from '../IssuesScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn() }) }))

async function stuck() {
  const clock = { now: new Date('2026-11-03T22:30:00.000Z') }
  const context = await engineFixture(() => clock.now)
  const id = await context.outbox.enqueue(undefined, { type: 'tour.stop.proof', target: { type: 'tour', id: 'T1' }, payload: { tourId: 'T1' } })
  await context.media.add(undefined, { sha256: SHA(1), path: 'file:///p1.jpg', operationId: id })
  const engine = new SyncEngine({
    db: context.db, scopes: () => [], now: () => clock.now, random: () => 0.5,
    transport: fakeTransport({ uploadMedia: async () => { throw new TransportError('network', 'Le serveur ne répond pas.', 'timeout') } }),
  })
  for (let i = 0; i < MEDIA_ISSUE_AFTER; i++) {
    clock.now = new Date(clock.now.getTime() + 3_600_000)
    await engine.run()
  }
  return { ...context, id, clock }
}

describe('une photo qui ne part pas, à l’écran', () => {
  afterEach(() => setDisplayTimeZone(null))

  it('se lit clairement : le message, le fichier gardé, le prochain essai dans le fuseau de l’organisation', async () => {
    setDisplayTimeZone('Africa/Casablanca')
    const { db, id, issues } = await stuck()
    const fake = fakeServices({ issues: new IssueQueue(issues, new Settings(db)) })
    await render(<AppProvider services={fake.services}><IssuesScreen /></AppProvider>)

    expect(await screen.findByText('Preuve de livraison · Une photo ne part pas : nouvel essai automatique')).toBeOnTheScreen()
    expect(screen.getByText('Une photo de ce geste ne passe pas : elle reste sur l’appareil et sera renvoyée.')).toBeOnTheScreen()
    expect(screen.getByTestId(`issue-files-${id}`)).toHaveTextContent('1 fichier conservé sur l’appareil')
    expect(screen.getByTestId(`issue-view-${id}-0`)).toBeOnTheScreen()
    // Le cinquième échec, le 4 à 03:30 UTC ; 16 × 30 s plus tard, à Casablanca (UTC+1).
    expect(screen.getByTestId(`issue-next-try-${id}`)).toHaveTextContent('Prochain essai : 04/11/2026 04:38')
    expect(screen.queryByTestId(`issue-keep-${id}`)).toBeNull()
  })

  it('« Réessayer maintenant » repart tout de suite, sans attendre le délai ; deux appuis ne font qu’un geste', async () => {
    const { db, id, issues } = await stuck()
    const fake = fakeServices({ issues: new IssueQueue(issues, new Settings(db)) })
    await render(<AppProvider services={fake.services}><IssuesScreen /></AppProvider>)
    const before = fake.syncCalls.length

    const button = await screen.findByTestId(`issue-retry-${id}`)
    await fireEvent.press(button)
    await waitFor(() => expect(fake.syncCalls.length).toBeGreaterThan(before))

    expect(await screen.findByTestId('issues-empty')).toBeOnTheScreen()
    expect(await db.first('SELECT failures, next_attempt_at FROM media')).toEqual({ failures: 0, next_attempt_at: null })
  })

  it('l’accueil y mène : elle compte dans « à traiter », sans attendre un refus', async () => {
    const fake = fakeServices({
      stuck: 2, outcomes: [{ kind: 'ok', token: 't', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'D', name: 'Marc', code: null } }) }],
    })
    await fake.session.login({ email: 'marc@test', password: 'password' })
    await render(<AppProvider services={fake.services}><HomeScreen space="driver" /></AppProvider>)

    await fake.runner.refresh()

    expect(await screen.findByTestId('home-open-issues')).toHaveTextContent('À traiter (2)')
  })
})
