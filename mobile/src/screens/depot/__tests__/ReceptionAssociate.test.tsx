import { fireEvent, render, screen } from '@testing-library/react-native'

import { ALIAS } from '@/offline/codes'
import { AppProvider } from '@/runtime/AppProvider'
import { depotFixture } from '@/testing/depotFixture'

import { ReceptionDetailScreen } from '../ReceptionDetailScreen'

jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

const AGENT = ['mobile.depot.access', 'receptions.view', 'receptions.check']

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

async function open(permissions: string[]) {
  const fixture = await depotFixture(permissions)
  await render(<AppProvider services={fixture.services}><ReceptionDetailScreen id="R1" /></AppProvider>)
  await screen.findByText('IKEA-45879')
  return fixture
}

describe('code externe inconnu en réception', () => {
  it('ne propose d’associer qu’avec `package_barcodes.manage`', async () => {
    await open(AGENT)
    await scan('EXT-458963214')

    expect(screen.getByTestId('scan-report-unknown')).toBeOnTheScreen()
    expect(screen.queryByTestId('scan-associate')).toBeNull()
  })

  it('associe le code à un colis attendu, puis le reconnaît au scan suivant, sans créer de colis', async () => {
    const { outbox } = await open([...AGENT, 'package_barcodes.manage'])
    await scan('EXT-458963214')

    await fireEvent.press(screen.getByTestId('scan-associate'))
    await fireEvent.press(await screen.findByTestId('associate-B-2'))
    expect(await screen.findByText('Code EXT-458963214 associé à B-2 : scannez-le de nouveau pour le constater.')).toBeOnTheScreen()

    await scan('EXT-458963214')
    const operations = await outbox.nextBatch(10)
    expect(operations.map((operation) => operation.type)).toEqual([ALIAS, 'reception.package.check'])
    expect(operations[0].payload).toMatchObject({ packageId: 'KB-2', code: 'EXT-458963214' })
    expect(operations[1].payload).toMatchObject({ receptionPackageId: 'PB-2', presence: 'received' })
  })
})
