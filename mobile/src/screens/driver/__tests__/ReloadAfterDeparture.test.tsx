import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'
import { tourLine } from '@/testing/toursDb'

import { LoadingScreen } from '../LoadingScreen'
import { StopScreen } from '../StopScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

const NOT_READY = 'Ce colis n’est pas prêt : attendez sa préparation au dépôt, ou laissez-le.'

/** La tournée T1 est partie ; B-1 prêt au chargement, refusé parce que le dépôt, hors ligne, ne l'avait pas envoyé. */
async function departed() {
  const driver = await driverDb(openNodeDb())
  const { db, commands, outbox, view } = driver
  const load = await commands.load(await view(), (await view()).lines.find((line) => line.package.barcode === 'B-1')!)
  await outbox.record([{ operationId: load, result: 'conflict', code: 'conflict', message: NOT_READY, current: { preparation: 'pending' } }])
  await db.run("UPDATE entities SET data = json_set(data, '$.actualStartAt', '2026-10-31T07:42:00Z', '$.status', 'in_progress') WHERE type = 'tour' AND id = 'T1'")
  await db.run("UPDATE entities SET data = json_set(data, '$.can', json('{\"arrive\":false,\"complete\":true,\"skip\":false}')) WHERE type = 'tour_stop'")
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands }, delivery: driver.delivery, activities: driver.activities,
    referentials: await new EntityCache(db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...driver, fake, load }
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('après le départ, le chargement n’est pas une impasse', () => {
  beforeEach(() => mockPush.mockClear())

  it('garde le scan ouvert et dit quoi faire d’un colis refusé', async () => {
    const f = await departed()
    await render(<AppProvider services={f.fake.services}><LoadingScreen id="T1" /></AppProvider>)

    expect(await screen.findByTestId('reload-open')).toHaveTextContent('2 colis ne sont pas chargés. S’ils sont dans le camion, scannez-les : le serveur vérifiera leur état.')
    expect(screen.getByTestId('scan-field')).toBeOnTheScreen()
    expect(screen.getByTestId('conflict-hint-B-1')).toHaveTextContent('Si le dépôt l’a préparé depuis, scannez-le de nouveau pour le recharger.')
    expect(screen.getByText('Tournée partie.')).toBeOnTheScreen()
  })

  it('un nouveau scan écrit une nouvelle opération et tranche le conflit, même si le cache le dit encore pas prêt', async () => {
    const f = await departed()
    await f.db.run("UPDATE entities SET data = json_set(data, '$.preparation', 'pending') WHERE id = 'OSP1'")
    await render(<AppProvider services={f.fake.services}><LoadingScreen id="T1" /></AppProvider>)
    await screen.findByTestId('reload-open')

    await scan('B-1')

    expect(await screen.findByText('2/3 chargés')).toBeOnTheScreen()
    const [operation] = await f.outbox.nextBatch(5)
    expect(operation).toMatchObject({ type: 'tour.package.load', payload: { servicePackageId: 'OSP1', status: 'loaded' } })
    expect(operation.operationId).not.toBe(f.load)
    expect(await f.outbox.counts()).toMatchObject({ pending: 1, conflict: 0, resolved: 1 })
  })

  it('un colis déjà chargé ou déjà livré ne se recharge pas', async () => {
    const f = await departed()
    await f.db.transaction((tx) => new EntityCache(f.db).applyRows(tx, { tours: [{ id: 'T1', number: 'T-MOI', date: '2026-10-31', depotId: 'D1', status: 'in_progress', actualStartAt: '2026-10-31T07:42:00Z' }], tourPackages: [tourLine('OSP1', 'T1', 'B-1', { preparation: 'delivered' }), tourLine('OSP3', 'T1', 'B-3', { preparation: 'loaded' }), tourLine('OSP2', 'T1', 'B-2')] }, 'driver'))
    await render(<AppProvider services={f.fake.services}><LoadingScreen id="T1" /></AppProvider>)
    await screen.findByTestId('reload-open')

    await scan('B-3')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-3 est déjà chargé.')
    await scan('B-1')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-1 est « Livré » : il ne se recharge plus.')
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('tout est chargé, ou la tournée est terminée : plus de scan', async () => {
    const f = await departed()
    await f.db.run("UPDATE entities SET data = json_set(data, '$.status', 'completed') WHERE type = 'tour' AND id = 'T1'")
    await render(<AppProvider services={f.fake.services}><LoadingScreen id="T1" /></AppProvider>)

    await screen.findByText('Tournée partie.')
    expect(screen.queryByTestId('scan-field')).toBeNull()
    expect(screen.queryByTestId('reload-open')).toBeNull()
  })

  it('à l’arrêt, un colis pas dans le camion mène au chargement ; rechargé, il se livre, et le conflit de livraison est tranché', async () => {
    const f = await departed()
    await render(<AppProvider services={f.fake.services}><StopScreen tourId="T1" stopId="S-T1" /></AppProvider>)

    expect(await screen.findByTestId('reload-B-1')).toHaveTextContent(/^Ce colis n’est pas dans le camion pour le serveur : scannez-le au chargement, puis livrez-le\./)
    expect(screen.queryByTestId('deliver-B-1')).toBeNull()

    await fireEvent.press(screen.getByTestId('reload-open-B-1'))
    expect(mockPush).toHaveBeenCalledWith('/driver/tours/T1')
    expect(screen.queryByTestId('reload-B-3')).toBeNull()
    expect(screen.getByTestId('deliver-B-3')).toBeOnTheScreen()
  })
})
