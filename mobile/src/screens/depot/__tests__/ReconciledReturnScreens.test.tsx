import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { depotReturnRows, depotReturnsDb, returnLine } from '@/testing/depotReturnsDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { ReturnDetailScreen } from '../ReturnDetailScreen'
import { ReturnListScreen } from '../ReturnListScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, replace: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

const CLOSED_AT = '2026-10-31T20:00:00Z'

async function fixture(patch: Record<string, unknown> = {}) {
  const depot = await depotReturnsDb(openNodeDb())
  await depot.db.transaction((tx) => depot.cache.applyRows(tx, { tourReturns: [{ ...depotReturnRows()[0], ...patch }, depotReturnRows()[1]] }, 'depot:D1'))
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ permissions: ['mobile.depot.access', 'tours.receive_returns'], depots: [{ id: 'D1', name: 'Paris Nord', code: 'PAR' }] }) }],
    depotReturns: { repository: depot.repository, commands: depot.commands },
    referentials: await new EntityCache(depot.db).referential(),
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })
  return { ...fake, ...depot }
}

const detail = (f: Awaited<ReturnType<typeof fixture>>, tourId = 'T5') => render(<AppProvider services={f.services}><ReturnDetailScreen tourId={tourId} /></AppProvider>)

const reconciledWithMissing = {
  reconciledAt: CLOSED_AT, closable: false,
  lines: [
    returnLine('OSP53', 'R-3', 'refused', { missing: true }),
    returnLine('OSP54', 'R-4', 'returned', { unloadCondition: 'ok', unloadedAt: '2026-10-31T17:00:00Z', confirmedAt: '2026-10-31T18:00:00Z', confirmCondition: 'ok' }),
  ],
}

describe('la clôture suit `closable`', () => {
  it('chauffeur pas déclaré : pas de clôture, et l’écran dit pourquoi', async () => {
    const f = await fixture()
    await detail(f, 'T6')

    expect(await screen.findByTestId('return-close-unavailable')).toHaveTextContent(/^Le chauffeur n’a pas déclaré la fin du déchargement/)
    expect(screen.queryByTestId('return-close-open')).toBeNull()
    expect(screen.getByTestId('confirm-R-9')).toBeOnTheScreen()
  })

  it('tournée pas partie : pas de clôture, et l’écran dit pourquoi', async () => {
    const f = await fixture({ closable: false, actualStartAt: null, tourStatus: 'planned', submittedAt: null })
    await detail(f)

    expect(await screen.findByTestId('return-close-unavailable')).toHaveTextContent(/^Cette tournée n’est pas encore partie/)
    expect(screen.queryByTestId('return-close-open')).toBeNull()
  })

  it('statut terminal sans déclaration : le serveur l’autorise, le bouton est là', async () => {
    const f = await fixture({ closable: true, submittedAt: null, tourStatus: 'completed' })
    await detail(f)

    expect(await screen.findByTestId('return-close-open')).toBeOnTheScreen()
    expect(screen.queryByTestId('return-close-unavailable')).toBeNull()
  })
})

describe('retour clôturé encore servi', () => {
  it('la liste le garde, avec son libellé', async () => {
    const f = await fixture(reconciledWithMissing)
    await render(<AppProvider services={f.services}><ReturnListScreen /></AppProvider>)

    expect(within(await screen.findByTestId('return-T-RETOUR')).getByText('Clôturé — colis manquants')).toBeOnTheScreen()
  })

  it('le détail : libellé, colis manquant marqué et à confirmer, plus de clôture', async () => {
    const f = await fixture(reconciledWithMissing)
    await detail(f)

    expect(await screen.findByTestId('return-step')).toHaveTextContent('Clôturé — colis manquants')
    expect(screen.queryByTestId('return-close-open')).toBeNull()
    expect(screen.queryByTestId('return-close-unavailable')).toBeNull()
    expect(screen.getByTestId('return-missing-R-3')).toHaveTextContent('Non retrouvé à la clôture')
    expect(screen.queryByTestId('return-missing-R-4')).toBeNull()

    await fireEvent.press(screen.getByTestId('confirm-R-3'))
    await fireEvent.press(screen.getByTestId('confirm-save'))

    expect(await screen.findByTestId('return-pending-R-3')).toBeOnTheScreen()
    expect((await f.outbox.nextBatch(5))[0]).toMatchObject({ type: 'depot.return.confirm', payload: { servicePackageId: 'OSP53' } })
  })

  it('un colis manquant se scanne encore', async () => {
    const f = await fixture(reconciledWithMissing)
    await detail(f)

    await fireEvent.changeText(await screen.findByTestId('scan-field'), 'r-3')
    await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')

    expect(screen.getByText('Confirmer R-3')).toBeOnTheScreen()
  })

  it('clôturé sans manquant : retour clôturé, rien à confirmer ni à scanner', async () => {
    const f = await fixture({ ...reconciledWithMissing, lines: [reconciledWithMissing.lines[1]] })
    await detail(f)

    expect(await screen.findByTestId('return-step')).toHaveTextContent('Retour clôturé')
    expect(screen.queryByTestId('scan-field')).toBeNull()
  })
})
