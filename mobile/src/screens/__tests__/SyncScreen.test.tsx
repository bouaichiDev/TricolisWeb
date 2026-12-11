import { fireEvent, render, screen } from '@testing-library/react-native'

import { AppProvider } from '@/runtime/AppProvider'
import { fakeServices } from '@/testing/fakeServices'

import { SyncScreen } from '../SyncScreen'

describe('écran de synchronisation', () => {
  it('affiche les compteurs en attente et en conflit, et le journal', async () => {
    const fake = fakeServices({
      counts: { pending: 3, conflict: 1, accepted: 12 },
      journal: [{ operationId: 'op-1', type: 'reception.package.check', status: 'conflict', occurredAt: '2026-10-30T08:00:00Z', message: 'Le colis a changé.' }],
    })

    await render(<AppProvider services={fake.services}><SyncScreen /></AppProvider>)

    expect(await screen.findByText('Constat d’un colis : Conflit')).toBeOnTheScreen()
    expect(screen.getByTestId('count-pending')).toHaveTextContent('3En attente')
    expect(screen.getByTestId('count-conflict')).toHaveTextContent('1En conflit')
    expect(screen.getByText('Le colis a changé.')).toBeOnTheScreen()
    expect(screen.getByText('Une opération en conflit n’a rien écrasé : la valeur du serveur est conservée.')).toBeOnTheScreen()
  })

  it('tranche un conflit depuis le journal, même quand son écran n’existe plus', async () => {
    const fake = fakeServices({
      counts: { conflict: 1 },
      journal: [{ operationId: 'op-1', type: 'reception.close', status: 'conflict', occurredAt: '2026-10-30T08:00:00Z', message: 'Cette réception a changé.' }],
    })
    await render(<AppProvider services={fake.services}><SyncScreen /></AppProvider>)

    await fireEvent.press(await screen.findByTestId('keep-op-1'))

    expect(fake.resolved).toEqual(['op-1'])
  })

  it('synchronise à la demande et signale le réseau coupé', async () => {
    const fake = fakeServices({ reports: [{ pushed: 0, accepted: 0, rejected: 0, conflicts: 0, retried: 0, pulled: 0, error: 'network' }] })
    await render(<AppProvider services={fake.services}><SyncScreen /></AppProvider>)

    await fireEvent.press(screen.getByTestId('sync-now'))

    expect(fake.syncCalls).toHaveLength(1)
    expect(screen.getByTestId('sync-error')).toHaveTextContent('Serveur injoignable. Les opérations restent sur l’appareil.')
    expect(screen.getByText('Nouvelle tentative dans 2 s')).toBeOnTheScreen()
  })
})
