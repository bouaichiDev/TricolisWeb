import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import { AppProvider } from '@/runtime/AppProvider'
import { depotReturnsDb } from '@/testing/depotReturnsDb'
import { fakeServices, profile } from '@/testing/fakeServices'

import { ReturnDetailScreen } from '../ReturnDetailScreen'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

async function fixture() {
  const depot = await depotReturnsDb(openNodeDb())
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ permissions: ['mobile.depot.access', 'tours.receive_returns'], depots: [{ id: 'D1', name: 'Paris Nord', code: 'PAR' }] }) }],
    depotReturns: { repository: depot.repository, commands: depot.commands },
    referentials: await new EntityCache(depot.db).referential(),
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })
  return { ...fake, ...depot }
}

async function scan(code: string) {
  await fireEvent.changeText(await screen.findByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('un colis chargé, caché du retour tant que son camion n’est pas attendu (`truckNotExpected`)', () => {
  it('chargé sur cette tournée : le dit, au lieu de « pas dans ce retour », sans rien écrire', async () => {
    const f = await fixture()
    await f.db.transaction((tx) => f.cache.applyRows(tx, { tourPackages: [{ id: 'L1', tourId: 'T6', package: { barcode: 'H-1' }, preparation: 'loaded' }] }, 'depot:D1'))
    await render(<AppProvider services={f.services}><ReturnDetailScreen tourId="T6" /></AppProvider>)

    await scan('H-1')

    expect(await screen.findByTestId('return-notice')).toHaveTextContent(/^Le colis H-1 est encore chargé sur cette tournée/)
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('tournée pas terminée, colis inconnu de l’appareil : le doute est dit', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><ReturnDetailScreen tourId="T6" /></AppProvider>)

    await scan('H-2')

    expect(await screen.findByTestId('return-notice')).toHaveTextContent(/il est peut-être encore dans le camion/)
  })

  it('déchargement déclaré : un code inconnu reste inconnu', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><ReturnDetailScreen tourId="T5" /></AppProvider>)

    await scan('H-3')

    expect(await screen.findByTestId('return-notice')).toHaveTextContent('Le colis H-3 n’est pas dans ce retour : rien n’est enregistré.')
  })
})

describe('refus et accès', () => {
  it('une confirmation refusée `too_old` a un libellé clair sur le colis', async () => {
    const f = await fixture()
    const view = (await f.repository.detail('T5'))!
    const id = await f.commands.confirm(view, view.groups.toConfirm[0], { condition: 'ok', reason: null, locationCode: null, photos: [] })
    await f.outbox.record([{ operationId: id, result: 'rejected', code: 'too_old', message: 'Trop ancien.' }])
    await render(<AppProvider services={f.services}><ReturnDetailScreen tourId="T5" /></AppProvider>)

    expect(await screen.findByTestId('return-refused-R-1')).toHaveTextContent(/^Confirmation refusée par le serveur : Opération trop ancienne/)
  })

  it('une clôture refusée `too_old` aussi', async () => {
    const f = await fixture()
    const view = (await f.repository.detail('T5'))!
    const id = await f.commands.close(view, 'Motif')
    await f.outbox.record([{ operationId: id, result: 'rejected', code: 'too_old', message: 'Trop ancien.' }])
    await render(<AppProvider services={f.services}><ReturnDetailScreen tourId="T5" /></AppProvider>)

    expect(await screen.findByTestId('return-close-refused')).toHaveTextContent(/Opération trop ancienne/)
  })

  it('venu du scanner : la confirmation du colis s’ouvre, rien n’est écrit sans l’agent', async () => {
    const f = await fixture()
    await render(<AppProvider services={f.services}><ReturnDetailScreen tourId="T5" initialCode="R-2" /></AppProvider>)

    expect(await screen.findByText('Confirmer R-2')).toBeOnTheScreen()
    expect(await f.outbox.counts()).toMatchObject({ pending: 0 })
  })
})
