import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { activitiesDb, NOW, today as at } from '@/testing/activitiesFixture'
import { activityRow, driverDb, restitutionRow } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { ActivityCard } from '../ActivityCard'
import { DriverActivityScreen } from '../DriverActivityScreen'
import { DriverTourListScreen } from '../DriverTourListScreen'
import { RestitutionScreen } from '../RestitutionScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

const login = { outcomes: [{ kind: 'ok' as const, token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }] }

async function driverFixture() {
  const driver = await driverDb(openNodeDb())
  const fake = fakeServices({
    ...login, driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery, returns: driver.returns,
    restitutions: driver.restitutions, activities: driver.activities, referentials: await new EntityCache(driver.db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

describe('la liste des tournées', () => {
  beforeEach(() => mockPush.mockClear())

  it('une carte par tournée : statut, véhicule, chauffeur, hors ligne, arrêts, action adaptée', async () => {
    const f = await driverFixture()
    await render(<AppProvider services={f.services}><DriverTourListScreen /></AppProvider>)

    const card = within(await screen.findByTestId('tour-T-MOI'))
    expect(card.getByText('Planifiée')).toBeOnTheScreen()
    expect(card.getByText('Véhicule VD 123')).toBeOnTheScreen()
    expect(card.getByText('Disponible hors ligne')).toBeOnTheScreen()
    expect(card.getByText('Charger le camion')).toBeOnTheScreen()
    expect(await card.findByText('Arrêts')).toBeOnTheScreen()
    expect(within(screen.getByTestId('tour-T-RETOUR')).getByText('Continuer la tournée')).toBeOnTheScreen()
  })

  it('une donnée absente ne s’affiche pas', async () => {
    const f = await driverFixture()
    await f.db.run("UPDATE entities SET data = json_set(data, '$.vehicle', json('null'), '$.driver', json('null')) WHERE type = 'tour' AND id = 'T1'")
    await render(<AppProvider services={f.services}><DriverTourListScreen /></AppProvider>)

    const card = within(await screen.findByTestId('tour-T-MOI'))
    expect(card.queryByText(/^Véhicule/)).toBeNull()
  })

  it('sans tournée, un état vide', async () => {
    const f = await driverFixture()
    await f.db.run("DELETE FROM entities WHERE type = 'tour'")
    await render(<AppProvider services={f.services}><DriverTourListScreen /></AppProvider>)

    expect(await screen.findByText('Aucune tournée qui vous est affectée.')).toBeOnTheScreen()
  })
})

describe('le temps de travail', () => {
  async function fixture(rows: Parameters<typeof activitiesDb>[0], start = NOW) {
    const driver = await activitiesDb(rows, start)
    const fake = fakeServices({ ...login, activities: driver.activities, referentials: await driver.cache.referential() })
    await fake.session.login({ email: 'marc@test', password: 'password' })
    return { ...fake, ...driver }
  }

  it('annonce la prochaine pause sans la présenter comme une obligation légale', async () => {
    const f = await fixture([activityRow('a1', 'work', at('10:00'), null)])
    await render(<AppProvider services={f.services}><ActivityCard clock={f.clock} /></AppProvider>)

    expect(await screen.findByTestId('break-next')).toHaveTextContent('Prochaine pause dans 2 h : 45 min recommandées (règle de l’entreprise)')
    expect(screen.queryByTestId('break-reminder')).toBeNull()
  })

  it('hors service, pas de prochaine pause', async () => {
    const f = await fixture([])
    await render(<AppProvider services={f.services}><ActivityCard clock={f.clock} /></AppProvider>)

    await screen.findByTestId('activity-off-duty')
    expect(screen.queryByTestId('break-next')).toBeNull()
  })
})

describe('l’activité', () => {
  beforeEach(() => mockPush.mockClear())

  it('donne la journée, et les retours mènent au camion', async () => {
    const f = await driverFixture()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { driverActivities: [activityRow('a9', 'work', new Date(Date.now() - 60_000).toISOString(), null)] }, 'driver'))
    await render(<AppProvider services={f.services}><DriverActivityScreen /></AppProvider>)

    expect(await screen.findByTestId('activity-today')).toBeOnTheScreen()
    expect(screen.getByTestId('activity-today-provisional')).toBeOnTheScreen()
    await fireEvent.press(await screen.findByTestId('activity-return-T-RETOUR'))
    expect(mockPush).toHaveBeenCalledWith('/driver/truck/T2')
  })
})

describe('la restitution, en détail', () => {
  it('liste les colis ; une fois vide, le dit', async () => {
    const f = await driverFixture()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { truckRestitutions: [restitutionRow('SP1', 'X-1')] }, 'driver'))
    await render(<AppProvider services={f.services}><RestitutionScreen /></AppProvider>)
    expect(await screen.findByTestId('restitution-line-X-1')).toBeOnTheScreen()
    await screen.unmount()

    await f.db.run("DELETE FROM entities WHERE type = 'truckRestitution'")
    await render(<AppProvider services={f.services}><RestitutionScreen /></AppProvider>)
    expect(await screen.findByTestId('restitution-empty')).toBeOnTheScreen()
  })
})
