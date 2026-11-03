import { fireEvent, render, screen, within } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { driverDb } from '@/testing/driverDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { TourStopsScreen } from '../TourStopsScreen'
import { TruckScreen } from '../TruckScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

async function fixture() {
  const driver = await driverDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ spaces: ['driver'], depots: [], driver: { id: 'DRV1', name: 'Marc', code: null }, permissions: ['mobile.driver.access'] }) }],
    driver: { repository: driver.repository, commands: driver.commands }, delivery: driver.delivery, returns: driver.returns,
    referentials: await new EntityCache(driver.db).referential(),
  })
  await fake.session.login({ email: 'marc@test', password: 'password' })
  return { ...fake, ...driver }
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('camion du chauffeur et retour au dépôt', () => {
  beforeEach(() => mockPush.mockClear())

  it('ouvre le camion depuis la tournée', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><TourStopsScreen tourId="T2" /></AppProvider>)

    await fireEvent.press(await screen.findByTestId('open-truck'))

    expect(mockPush).toHaveBeenCalledWith('/driver/truck/T2')
  })

  it('montre l’inventaire par groupe et signale un code inconnu sans rien écrire', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><TruckScreen tourId="T2" /></AppProvider>)

    expect(await screen.findByText('À livrer (1)')).toBeOnTheScreen()
    expect(screen.getByTestId('group-toReturn-R-2')).toHaveTextContent('R-2')
    expect(screen.getByText('Endommagés / exceptions (1)')).toBeOnTheScreen()
    expect(screen.getByText('Déchargés — à confirmer par le dépôt (1)')).toBeOnTheScreen()
    expect(screen.getByText('1 colis livré')).toBeOnTheScreen()

    await scan('ZZZ')
    expect(screen.getByTestId('truck-notice')).toHaveTextContent('Le colis ZZZ n’est pas dans ce camion : rien n’est enregistré.')
    await scan('R-6')
    expect(screen.getByTestId('truck-notice')).toHaveTextContent('Le colis R-6 est déjà déchargé.')
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('décharge un colis endommagé d’un scan : motif exigé, puis en attente d’envoi', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><TruckScreen tourId="T2" /></AppProvider>)
    await screen.findByText('À livrer (1)')

    await scan('r-2')
    await fireEvent.press(screen.getByTestId('unload-condition-damaged'))
    await fireEvent.press(screen.getByTestId('unload-save'))
    expect(screen.getByTestId('unload-error')).toHaveTextContent('Précisez le motif : il est obligatoire pour « Endommagé ».')

    await fireEvent.changeText(screen.getByTestId('unload-reason'), 'Carton enfoncé')
    await fireEvent.press(screen.getByTestId('unload-save'))

    expect(await screen.findByTestId('truck-pending-R-2')).toBeOnTheScreen()
    expect(screen.getByTestId('group-exceptions-R-2')).toBeOnTheScreen()
    expect(within(screen.getByTestId('truck-line-R-2')).getByText('État : Endommagé · Carton enfoncé')).toBeOnTheScreen()
    expect((await f.outbox.nextBatch(5))[0]).toMatchObject({ type: 'tour.package.unload', payload: { servicePackageId: 'OSP22', condition: 'damaged', reason: 'Carton enfoncé' } })
  })

  it('termine le déchargement avec des colis restants : motif exigé, puis déclaré en attente d’envoi', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><TruckScreen tourId="T2" /></AppProvider>)

    await fireEvent.press(await screen.findByTestId('unload-R-3'))
    await fireEvent.press(screen.getByTestId('unload-save'))
    expect(await screen.findByTestId('truck-pending-R-3')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('return-submit-open'))
    expect(screen.getByTestId('return-remaining')).toHaveTextContent('2 colis restent dans le camion :')
    expect(screen.getByTestId('return-remaining-R-1')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('return-submit'))
    expect(screen.getByTestId('return-error')).toHaveTextContent('Des colis restent dans le camion : précisez le motif.')

    await fireEvent.changeText(screen.getByTestId('return-reason'), 'R-1 et R-2 relivrés demain')
    await fireEvent.press(screen.getByTestId('return-submit'))

    expect(await screen.findByTestId('return-step')).toHaveTextContent('Fin du déchargement en attente d’envoi')
    expect(screen.queryByTestId('return-submit-open')).toBeNull()
    const submit = (await f.outbox.forTarget(undefined, { type: 'tour', id: 'T2' }, ['pending'])).find((operation) => operation.type === 'tour.return.submit')!
    expect(submit.payload).toEqual({ tourId: 'T2', reason: 'R-1 et R-2 relivrés demain' })
    expect(await f.outbox.dependenciesOf(submit.operationId)).toHaveLength(1)
  })

  it('montre le retour clôturé par le dépôt, sans plus rien offrir', async () => {
    const f = await fixture()
    await f.db.run("UPDATE entities SET data = json_set(data, '$.return', json('{\"submittedAt\":\"2026-10-31T18:00:00Z\",\"reconciledAt\":\"2026-10-31T18:30:00Z\"}')) WHERE type = 'tour' AND id = 'T2'")
    await render(<AppProvider services={f.services}><TruckScreen tourId="T2" /></AppProvider>)

    expect(await screen.findByTestId('return-step')).toHaveTextContent('Retour clôturé par le dépôt')
    expect(screen.queryByTestId('scan-field')).toBeNull()
    expect(screen.queryByTestId('unload-R-1')).toBeNull()
  })

  it('dit qu’une tournée absente de l’appareil est introuvable', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><TruckScreen tourId="NOPE" /></AppProvider>)

    expect(await screen.findByTestId('truck-not-found')).toHaveTextContent('Tournée introuvable sur l’appareil : synchronisez.')
  })
})
