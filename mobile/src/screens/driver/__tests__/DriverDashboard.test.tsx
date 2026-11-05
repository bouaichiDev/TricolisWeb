import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { completionDb } from '@/testing/completionDb'
import { restitutionRow } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { DriverDashboard } from '../DriverDashboard'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

async function fixture(options: Parameters<typeof fakeServices>[0] = {}) {
  const driver = await completionDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery, returns: driver.returns,
    restitutions: driver.restitutions, activities: driver.activities, referentials: await new EntityCache(driver.db).referential(),
    ...options,
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

const show = (f: Awaited<ReturnType<typeof fixture>>) => render(<AppProvider services={f.services}><DriverDashboard /></AppProvider>)

describe('tableau de bord du chauffeur', () => {
  beforeEach(() => mockPush.mockClear())

  it('salue, nomme l’organisation et donne la tournée qui roule, avec ses colis', async () => {
    const f = await fixture()
    await show(f)

    const card = await screen.findByTestId('dashboard-tour')
    expect(screen.getByText('Bonjour Sara Agent')).toBeOnTheScreen()
    expect(screen.getByText('Tricolis Démo')).toBeOnTheScreen()
    expect(within(card).getByText('T-RETOUR')).toBeOnTheScreen()
    expect(within(card).getByText('Véhicule VD 123')).toBeOnTheScreen()
    expect(within(await screen.findByTestId('dashboard-loaded')).getByText('1')).toBeOnTheScreen()
    expect(within(screen.getByTestId('dashboard-delivered')).getByText('1')).toBeOnTheScreen()
    expect(within(screen.getByTestId('dashboard-not-delivered')).getByText('2')).toBeOnTheScreen()
    expect(within(screen.getByTestId('dashboard-to-return')).getByText('2')).toBeOnTheScreen()
  })

  it('continue vers les arrêts d’une tournée partie, le chargement d’une tournée à charger, le camion d’un retour', async () => {
    const f = await fixture()
    await show(f)
    await fireEvent.press(await screen.findByTestId('continue-tour'))
    expect(mockPush).toHaveBeenLastCalledWith('/driver/stops/T2')
    await screen.unmount()

    await f.tour('T2', { status: 'completed', returnOnly: false })
    await show(f)
    await screen.findByText('T-MOI')
    await fireEvent.press(screen.getByTestId('continue-tour'))
    expect(mockPush).toHaveBeenLastCalledWith('/driver/tours/T1')
    await screen.unmount()

    await f.tour('T1', { status: 'completed', returnOnly: true })
    await show(f)
    await screen.findByText('T-MOI')
    expect(screen.getByTestId('continue-tour')).toHaveTextContent('Décharger le camion')
    await fireEvent.press(screen.getByTestId('continue-tour'))
    expect(mockPush).toHaveBeenLastCalledWith('/driver/truck/T1')
  })

  it('n’invente rien : sans véhicule, pas de ligne ; sans tournée, un état vide, et l’accès aux tournées reste', async () => {
    const f = await fixture()
    await f.db.run("UPDATE entities SET data = json_set(data, '$.vehicle', json('null')) WHERE type = 'tour' AND id = 'T2'")
    await show(f)
    await screen.findByTestId('dashboard-tour')
    expect(screen.queryByText(/^Véhicule/)).toBeNull()
    await screen.unmount()

    await f.db.run("DELETE FROM entities WHERE type = 'tour'")
    await show(f)
    expect(await screen.findByTestId('dashboard-empty')).toBeOnTheScreen()
    expect(screen.queryByTestId('continue-tour')).toBeNull()
    await fireEvent.press(screen.getByTestId('open-driver-tours'))
    expect(mockPush).toHaveBeenLastCalledWith('/driver/tours')
  })

  it('dit ce qui attend l’envoi à part, sans le présenter comme confirmé', async () => {
    const f = await fixture()
    const inventory = (await f.returns.repository.inventory('T2'))!
    await f.returns.commands.unload(inventory, inventory.groups.toReturn[0], { condition: 'ok', reason: null, photos: [] })
    await show(f)

    expect(await screen.findByTestId('dashboard-pending')).toHaveTextContent('1 geste sur l’appareil, en attente d’envoi')
  })

  it('montre les opérations en attente et les conflits ; la synchronisation et « à traiter » s’ouvrent', async () => {
    const f = await fixture({ counts: { pending: 3, conflict: 1 } })
    await f.runner.refresh()
    await show(f)

    expect(await screen.findByText('3 opérations en attente sur l’appareil')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('open-sync'))
    expect(mockPush).toHaveBeenLastCalledWith('/sync')
    await fireEvent.press(screen.getByTestId('home-open-issues'))
    expect(mockPush).toHaveBeenLastCalledWith('/issues')
  })

  it('les colis à restituer tiennent en une carte, qui ouvre le détail', async () => {
    const f = await fixture()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { truckRestitutions: [restitutionRow('SP1', 'X-1')] }, 'driver'))
    await show(f)

    const card = await screen.findByTestId('restitution-summary')
    expect(within(card).getByText('Colis à restituer (1)')).toBeOnTheScreen()
    expect(screen.queryByTestId('restitution-line-X-1')).toBeNull()
    await fireEvent.press(card)
    expect(mockPush).toHaveBeenLastCalledWith('/driver/restitution')
  })

  it('sans colis à restituer, pas de carte', async () => {
    const f = await fixture()
    await show(f)
    await screen.findByTestId('dashboard-tour')

    expect(screen.queryByTestId('restitution-summary')).toBeNull()
  })

  it('reste lisible quand les modules de la tournée ne se lisent pas', async () => {
    const f = await fixture()
    jest.spyOn(f.returns.repository, 'inventory').mockRejectedValue(new Error('base occupée'))
    await show(f)

    expect(await screen.findByTestId('dashboard-tour')).toBeOnTheScreen()
    expect(screen.queryByTestId('dashboard-loaded')).toBeNull()
  })
})
