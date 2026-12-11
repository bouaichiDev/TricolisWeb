import { fireEvent, render, screen } from '@testing-library/react-native'

import { FINISH } from '@/depot/tours/preparationEnd'
import { EntityCache } from '@/offline/cache'
import { AppProvider } from '@/runtime/AppProvider'
import { toursFixture } from '@/testing/toursFixture'

import { TourPrepareScreen } from '../TourPrepareScreen'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

describe('fin de préparation d’une tournée', () => {
  it('annonce le reste à préparer, fait choisir le quai, puis montre la fin en attente', async () => {
    const fixture = await toursFixture()
    await fixture.db.transaction((tx) => new EntityCache(fixture.db).applyRows(tx, { depotDocks: [{ id: 'Q1', depotId: 'D1', code: 'Q1', name: 'Quai nord' }] }, 'depot:D1'))
    await render(<AppProvider services={fixture.services}><TourPrepareScreen id="T1" /></AppProvider>)
    await screen.findByTestId('line-B-1')

    await fireEvent.press(screen.getByTestId('preparation-finish'))
    expect(screen.getByTestId('finish-remaining')).toHaveTextContent('3 colis restent à préparer : ils resteront signalés.')
    await fireEvent.press(await screen.findByTestId('dock-Q1'))
    await fireEvent.press(screen.getByTestId('finish-confirm'))

    expect(await screen.findByText('Fin de préparation en attente d’envoi')).toBeOnTheScreen()
    const [operation] = await fixture.outbox.ofTypes(undefined, [FINISH], ['pending'])
    expect(operation?.payload).toEqual({ tourId: 'T1', dockId: 'Q1' })

    // Pour changer de quai, le bouton le dit et le quai choisi est présélectionné.
    await fireEvent.press(screen.getByText('Changer de quai'))
    expect(await screen.findByTestId('dock-Q1')).toBeSelected()
  })
})
