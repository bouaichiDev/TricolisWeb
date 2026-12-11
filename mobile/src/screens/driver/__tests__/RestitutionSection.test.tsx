import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb, restitutionRow } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { RestitutionSection } from '../RestitutionSection'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

async function fixture(rows = [restitutionRow('SP1', 'X-1'), restitutionRow('SP2', 'X-2')]) {
  const driver = await driverDb(openNodeDb())
  const cache = new EntityCache(driver.db)
  await driver.db.transaction((tx) => cache.applyRows(tx, { truckRestitutions: rows }, 'driver'))
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    restitutions: driver.restitutions, referentials: await cache.referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

const show = (f: Awaited<ReturnType<typeof fixture>>) => render(<AppProvider services={f.services}><RestitutionSection /></AppProvider>)

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('section « Colis à restituer »', () => {
  beforeEach(() => mockPush.mockClear())

  it('rien à restituer : rien à l’écran', async () => {
    const f = await fixture([])
    await show(f)

    await expect(screen.findByTestId('restitution-section', {}, { timeout: 200 })).rejects.toBeTruthy()
  })

  it('montre le colis, la tournée et l’état ; aucun accès à la tournée ni livraison', async () => {
    const f = await fixture()
    await show(f)

    const line = await screen.findByTestId('restitution-line-X-1')
    expect(within(line).getByText('X-1')).toBeOnTheScreen()
    expect(within(line).getByText('Tournée T-ANCIENNE')).toBeOnTheScreen()
    expect(within(line).getByText('Chargé')).toBeOnTheScreen()
    expect(screen.getByTestId('restitution-count')).toHaveTextContent('Colis à restituer (2)')

    await fireEvent.press(screen.getByTestId('restitution-line-X-1'))
    expect(mockPush).not.toHaveBeenCalled()
    expect(screen.queryByText(/livr/i)).toBeNull()
    expect(screen.queryByText(/arrêt/i)).toBeNull()
  })

  it('choisir, décrire, enregistrer : en attente d’envoi, jamais confirmé, sans doublon', async () => {
    const f = await fixture()
    await show(f)

    await fireEvent.press(await screen.findByTestId('restitution-open-X-1'))
    await fireEvent.press(await screen.findByTestId('restitution-condition-damaged'))
    await fireEvent.press(screen.getByTestId('restitution-save'))
    expect(await screen.findByTestId('restitution-error')).toHaveTextContent(/Précisez le motif/)

    await fireEvent.changeText(screen.getByTestId('restitution-reason'), 'Carton ouvert')
    await fireEvent.press(screen.getByTestId('restitution-save'))

    expect(await screen.findByTestId('restitution-pending-X-1')).toHaveTextContent('En attente d’envoi')
    expect(screen.queryByTestId('restitution-open-X-1')).toBeNull()
    expect(screen.queryByTestId('restitution-sent-X-1')).toBeNull()
    expect(await f.outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('scanner ouvre le colis ; inconnu : le dit, rien d’écrit ; déjà restitué : le dit', async () => {
    const f = await fixture()
    await show(f)
    await screen.findByTestId('restitution-line-X-1')

    await scan('INCONNU')
    expect(await screen.findByTestId('restitution-notice')).toHaveTextContent(/Le colis INCONNU n’est pas à restituer/)
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })

    await scan('x-1')
    await fireEvent.press(await screen.findByTestId('restitution-save'))
    await screen.findByTestId('restitution-pending-X-1')

    await scan('X-1')
    expect(await screen.findByTestId('restitution-notice')).toHaveTextContent(/déjà/)
  })

  it('un refus du serveur se voit sur le colis, renvoie vers « à traiter », et le geste peut se refaire', async () => {
    const f = await fixture()
    const view = await f.restitutions.repository.view()
    const id = await f.restitutions.commands.restitute(view, view.lines[0], { condition: 'ok', reason: null, photos: [] })
    await f.outbox.record([{ operationId: id, result: 'rejected', code: 'not_found', message: 'Ce colis a été rechargé par un autre chauffeur.' }])
    await show(f)

    expect(await screen.findByTestId('restitution-refused-X-1')).toHaveTextContent(/Ce colis a été rechargé par un autre chauffeur/)
    expect(screen.getByTestId('restitution-open-X-1')).toBeOnTheScreen()
  })

  it('référentiel sans état configuré : le dit, sans proposer de geste', async () => {
    const f = await fixture()
    await f.db.run("UPDATE referentials SET data = json_set(data, '$.settings.returns', json('{}'))")
    await show(f)

    expect(await screen.findByTestId('restitution-not-configured')).toBeOnTheScreen()
    expect(screen.queryByTestId('restitution-open-X-1')).toBeNull()
    expect(screen.queryByTestId('scan-field')).toBeNull()
  })
})
