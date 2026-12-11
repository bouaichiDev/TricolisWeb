import { act, render, screen } from '@testing-library/react-native'

import type { ResumePlan } from '@/driver/resume/resumable'
import { fakeServices, profile } from '@/testing/fakeServices'

import { AppProvider } from '../AppProvider'
import { SessionGate } from '../SessionGate'

const mockReplace = jest.fn()
const mockPush = jest.fn()
let mockTop: string[] = []
jest.mock('expo-router', () => ({ useRouter: () => ({ replace: mockReplace, push: mockPush }), useSegments: () => mockTop }))

const activity = (serviceId: string) => ({ tourId: 'T1', tourNumber: 'T-MOI', stopId: 'ST1', stopName: 'Client', stopSequence: 1, serviceId, serviceName: 'Montage', orderNumber: null, startedAt: '2026-11-05T09:00:00Z', provisional: true, sheet: null })

let last: ReturnType<typeof fakeServices> | null = null

async function open(plan: ResumePlan, spaces: ('driver' | 'depot')[] = ['driver']) {
  mockReplace.mockClear()
  mockPush.mockClear()
  mockTop = []
  const fake = fakeServices({ outcomes: [{ kind: 'ok', token: 't', profile: profile({ spaces }) }], resume: { plan: async () => plan } })
  await act(() => fake.session.login({ email: 'a@test', password: 'password' }).then(() => undefined))
  last = fake
  await render(<AppProvider services={fake.services}><SessionGate /></AppProvider>)
  await act(async () => { await Promise.resolve() })
}

describe('reprise au démarrage', () => {
  it('une activité en cours : l’accueil, puis directement son écran', async () => {
    await open({ activities: [activity('S1')], stale: [], settled: [] })
    expect(mockReplace).toHaveBeenCalledWith('/driver')
    expect(mockPush).not.toHaveBeenCalled()

    // L'accueil affiché, l'activité s'ouvre au-dessus, une seule fois.
    mockTop = ['driver']
    await screen.rerender(<AppProvider services={last!.services}><SessionGate /></AppProvider>)
    expect(mockPush).toHaveBeenCalledWith('/driver/stop/ST1?tour=T1&service=S1')
    await screen.rerender(<AppProvider services={last!.services}><SessionGate /></AppProvider>)
    expect(mockPush).toHaveBeenCalledTimes(1)
  })

  it('plusieurs : l’écran de choix', async () => {
    await open({ activities: [activity('S1'), activity('S2')], stale: [], settled: [] })
    mockTop = ['driver']
    await screen.rerender(<AppProvider services={last!.services}><SessionGate /></AppProvider>)

    expect(mockPush).toHaveBeenCalledWith('/driver/resume')
  })

  it('rien à reprendre, ou un compte qui n’est que du dépôt : l’arrivée habituelle', async () => {
    await open({ activities: [], stale: [], settled: [] })
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockReplace).toHaveBeenLastCalledWith('/driver')

    await open({ activities: [activity('S1')], stale: [], settled: [] }, ['depot'])
    expect(mockPush).not.toHaveBeenCalled()
    expect(mockReplace).toHaveBeenLastCalledWith('/depot')
  })
})
