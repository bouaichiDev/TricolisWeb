import { fireEvent, render, screen, within } from '@testing-library/react-native'
import { Linking } from 'react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { DriverTourListScreen } from '../DriverTourListScreen'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), back: jest.fn() }) }))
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

const FACTS = {
  distanceMeters: 42_500,
  plannedMinutes: 570,
  estimatedMinutes: null,
  weightKg: 84.5,
  weightComplete: true,
  volumeM3: 1.25,
  volumeComplete: false,
  departure: { name: 'Dépôt Nord', line1: '12 rue du Port', postalCode: '1003', city: 'Lausanne', latitude: 46.5, longitude: 6.6 },
}

/** Tout est relu dans SQLite, comme hors ligne : aucune donnée de l'écran ne vient du réseau. */
async function show(patch: Record<string, unknown>) {
  const f = await driverFixture()
  for (const [path, value] of Object.entries(patch)) {
    await f.db.run(`UPDATE entities SET data = json_set(data, '$.${path}', json(?)) WHERE type = 'tour' AND id = 'T1'`, [JSON.stringify(value)])
  }
  await render(<AppProvider services={f.services}><DriverTourListScreen /></AppProvider>)
  return within(await screen.findByTestId('tour-T-MOI'))
}

describe('carte d’une tournée', () => {
  it('montre, depuis l’appareil, les dates, le départ et les quatre chiffres', async () => {
    const card = await show({ plannedStartAt: '2026-11-04T08:00:00+00:00', plannedEndAt: '2026-11-04T17:30:00+00:00', card: FACTS })

    expect(card.getByText('04/11/2026 · 08:00 – 17:30')).toBeOnTheScreen()
    expect(card.getByText('Dépôt Nord')).toBeOnTheScreen()
    expect(card.getByText('12 rue du Port, 1003 Lausanne')).toBeOnTheScreen()
    expect(card.getByTestId('tour-distance-T-MOI')).toHaveTextContent('42,5 kmDistance')
    expect(card.getByTestId('tour-duration-T-MOI')).toHaveTextContent('9 h 30Durée prévue')
    expect(card.getByTestId('tour-weight-T-MOI')).toHaveTextContent('84,5 kgPoids')
    expect(card.getByTestId('tour-volume-T-MOI')).toHaveTextContent('≥ 1,25 m³Volume')
    expect(card.getByText('Charger le camion')).toBeOnTheScreen()
  })

  it('une tournée de nuit affiche ses deux dates', async () => {
    const card = await show({ plannedStartAt: '2026-11-04T22:00:00+00:00', plannedEndAt: '2026-11-05T06:00:00+00:00', card: FACTS })

    expect(card.getByText('04/11/2026 22:00 → 05/11/2026 06:00')).toBeOnTheScreen()
  })

  it('une ligne reçue avant cette version : rien n’est inventé, tout se dit inconnu', async () => {
    const card = await show({})

    expect(card.getByText('Départ non défini')).toBeOnTheScreen()
    for (const id of ['distance', 'weight', 'volume']) expect(card.getByTestId(`tour-${id}-T-MOI`)).toHaveTextContent(/^—/)
    expect(card.getByTestId('tour-duration-T-MOI')).toHaveTextContent('—Durée')
    expect(card.queryByTestId('tour-departure-nav-T-MOI')).toBeNull()
  })

  it('un dépôt sans adresse garde son nom ; sans coordonnées, pas de navigation', async () => {
    const card = await show({ card: { ...FACTS, departure: { ...FACTS.departure, line1: null, postalCode: null, city: null, latitude: null, longitude: null } } })

    expect(card.getByText('Dépôt Nord')).toBeOnTheScreen()
    expect(card.queryByTestId('tour-departure-nav-T-MOI')).toBeNull()
  })

  it('avec des coordonnées, la navigation s’ouvre sans ouvrir la tournée', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    const card = await show({ card: FACTS })

    await fireEvent.press(card.getByTestId('tour-departure-nav-T-MOI'))

    expect(open).toHaveBeenCalledWith('https://www.google.com/maps/dir/?api=1&destination=46.5,6.6')
    open.mockRestore()
  })
})
