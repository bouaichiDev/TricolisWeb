import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { DriverTourListScreen } from '../DriverTourListScreen'
import { LoadingScreen } from '../LoadingScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))

async function fixture() {
  const driver = await driverDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands },
    referentials: await new EntityCache(driver.db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('chargement du camion', () => {
  beforeEach(() => mockPush.mockClear())

  it('liste les tournées du chauffeur avec leur manifeste', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><DriverTourListScreen /></AppProvider>)

    expect(await screen.findByText('1/3 chargés')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('tour-T-MOI'))

    expect(mockPush).toHaveBeenCalledWith('/driver/tours/T1')
  })

  it('charge d’un scan, et dit ce qui ne se charge pas', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><LoadingScreen id="T1" /></AppProvider>)
    await screen.findByText('1/3 chargés')

    await scan('b-1')
    expect(await screen.findByText('2/3 chargés')).toBeOnTheScreen()
    expect((await f.outbox.nextBatch(5))[0]).toMatchObject({ type: 'tour.package.load', payload: { servicePackageId: 'OSP1' } })

    await scan('B-3')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-3 est déjà chargé.')
    await scan('B-2')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-2 n’est pas prêt : attendez sa préparation au dépôt.')
    await scan('ZZZ')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis ZZZ n’est pas dans cette tournée.')
    expect(await f.outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('part partiellement avec un motif ; ce qui manque peut encore monter, le serveur jugera', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><LoadingScreen id="T1" /></AppProvider>)
    await screen.findByText('1/3 chargés')

    await fireEvent.press(screen.getByTestId('depart-open'))
    expect(screen.getByText('2 colis ne sont pas chargés.')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('depart-confirm'))
    expect(screen.getByTestId('depart-error')).toHaveTextContent('Précisez pourquoi vous partez sans tout charger.')
    await fireEvent.changeText(screen.getByTestId('depart-reason'), 'B-2 pas prêt')
    await fireEvent.press(screen.getByTestId('depart-confirm'))

    expect(await screen.findByText('Départ en attente d’envoi.')).toBeOnTheScreen()
    expect(screen.getByTestId('reload-open')).toBeOnTheScreen()
    expect(screen.getByTestId('scan-field')).toBeOnTheScreen()
    expect((await f.outbox.nextBatch(5))[0]).toMatchObject({ type: 'tour.depart', payload: { partial: true, reason: 'B-2 pas prêt' } })
  })

  it('n’offre pas le départ d’une tournée confirmée non planifiée, et le dit clairement', async () => {
    const f = await fixture()
    await f.db.run("UPDATE entities SET data = json_set(data, '$.status', 'confirmed') WHERE type = 'tour'")
    await render(<AppProvider services={f.services}><LoadingScreen id="T1" /></AppProvider>)

    expect(await screen.findByTestId('not-departable')).toHaveTextContent('Cette tournée est « Confirmée » : elle doit d’abord être planifiée au back-office. Demandez au planificateur.')
    expect(screen.queryByTestId('depart-open')).toBeNull()
  })

  it('ne compte jamais chargé un colis dont le chargement a été refusé', async () => {
    const f = await fixture()
    const id = await f.commands.load((await f.view())!, (await f.view())!.lines.find((line) => line.package.barcode === 'B-1')!)
    await f.outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Ce colis n’est pas prêt.', current: { preparation: 'damaged' } }])
    await render(<AppProvider services={f.services}><LoadingScreen id="T1" /></AppProvider>)

    expect(await screen.findByText('1/3 chargés')).toBeOnTheScreen()
  })

  it('dit la raison du serveur sur un chargement en conflit, pas « un autre agent »', async () => {
    const f = await fixture()
    const id = await f.commands.load((await f.view())!, (await f.view())!.lines.find((line) => line.package.barcode === 'B-1')!)
    await f.outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', message: 'Ce colis est en anomalie : un responsable doit statuer avant de le remettre en circulation.', current: { preparation: 'prepared' } }])
    await render(<AppProvider services={f.services}><LoadingScreen id="T1" /></AppProvider>)

    expect(await screen.findByText('Ce colis est en anomalie : un responsable doit statuer avant de le remettre en circulation.')).toBeOnTheScreen()
    expect(screen.queryByText(/un autre agent/)).toBeNull()
  })
})
