import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { openNodeDb } from '@/offline/testing/nodeDb'
import type { Referentials } from '@/offline/transport'
import { AppProvider } from '@/runtime/AppProvider'
import { fakeServices, profile } from '@/testing/fakeServices'
import { stockDb } from '@/testing/stockDb'

import { StoreScreen } from '../StoreScreen'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))

const REFERENTIALS: Referentials = {
  statuses: [{ source: 'stock_location', code: 'temporary', label: 'Zone tampon', position: 40, requiresReason: false }],
  transitions: [],
  settings: { storage: { locationStatuses: ['active', 'temporary'], temporaryLocationStatuses: ['temporary'] } },
}

/** Le stock de `stockDb`, plus un emplacement d'attente `#QUAI-1` servi « temporary ». */
async function open(referentials: Referentials | null = REFERENTIALS) {
  const stock = await stockDb(openNodeDb())
  await stock.db.transaction((tx) => new EntityCache(stock.db).applyRows(tx, {
    stockLocations: [
      { id: 'L1', depotId: 'D1', code: 'A-01', barcode: 'LOC-A01', zone: 'A', status: 'active' },
      { id: 'L2', depotId: 'D1', code: 'A-02', barcode: 'LOC-A02', zone: 'A', status: 'active' },
      { id: 'L9', depotId: 'D1', code: '#QUAI-1', barcode: 'LOC-Q1', zone: null, status: 'temporary' },
    ],
  }, 'depot:D1'))
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't1', profile: profile({ permissions: ['mobile.depot.access', 'packages.store'], depots: [{ id: 'D1', name: 'Paris Nord', code: 'PAR' }] }) }],
    stock: { repository: stock.repository, commands: stock.commands },
    referentials,
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })
  await render(<AppProvider services={fake.services}><StoreScreen depotId="D1" /></AppProvider>)
  return stock
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('rangement sur un emplacement temporaire', () => {
  it('signale l’emplacement d’attente, avec le libellé du référentiel, et y range', async () => {
    const stock = await open()

    await scan('LOC-Q1')
    expect(await screen.findByText('Emplacement #QUAI-1 : scannez les colis à y ranger')).toBeOnTheScreen()
    expect(screen.getByTestId('store-temporary')).toHaveTextContent('Zone tampon')

    await scan('B-1')
    expect(await screen.findByTestId('stored-B-1')).toBeOnTheScreen()
    expect((await stock.outbox.nextBatch(5))[0].payload).toMatchObject({ locationId: 'L9', locationCode: '#QUAI-1' })
  })

  it('ne signale rien sur un emplacement actif', async () => {
    await open()

    await scan('LOC-A01')

    expect(await screen.findByText('Emplacement A-01 : scannez les colis à y ranger')).toBeOnTheScreen()
    expect(screen.queryByTestId('store-temporary')).toBeNull()
  })

  it('sans libellé au référentiel, garde le texte de l’application', async () => {
    await open({ ...REFERENTIALS, statuses: [] })

    await scan('LOC-Q1')

    expect(await screen.findByTestId('store-temporary')).toHaveTextContent('Temporaire')
  })
})
