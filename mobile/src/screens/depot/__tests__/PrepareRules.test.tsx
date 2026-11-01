import { fireEvent, render, screen } from '@testing-library/react-native'

import { EntityCache } from '@/offline/cache'
import { AppProvider } from '@/runtime/AppProvider'
import { tourLine } from '@/testing/toursDb'
import { toursFixture } from '@/testing/toursFixture'

import { TourPrepareScreen } from '../TourPrepareScreen'

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }))
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

type F = Awaited<ReturnType<typeof toursFixture>>

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

async function open(fixture: F) {
  await render(<AppProvider services={fixture.services}><TourPrepareScreen id="T1" /></AppProvider>)
  await screen.findByTestId('line-B-1')
}

const serve = (fixture: F, barcode: string, id: string, preparation: string) =>
  fixture.db.transaction((tx) => new EntityCache(fixture.db).applyRows(tx, { tourPackages: [tourLine(id, 'T1', barcode, { preparation })] }, 'depot:D1'))

describe('ce que la préparation offre (`settings.prepare`)', () => {
  it('n’offre que les cibles servies, sans « à préparer » ni les états d’après le chargement', async () => {
    const fixture = await toursFixture()
    await open(fixture)

    await fireEvent.press(screen.getByTestId('line-B-1'))

    expect(screen.getByTestId('status-prepared')).toBeOnTheScreen()
    expect(screen.getByTestId('status-damaged')).toBeOnTheScreen()
    expect(screen.queryByTestId('status-pending')).toBeNull()
    expect(screen.queryByTestId('status-loaded')).toBeNull()
    expect(screen.queryByTestId('status-unloaded')).toBeNull()
    expect(screen.queryByTestId('status-returned')).toBeNull()
  })

  it('un colis figé ne se prépare plus : ni au toucher, ni au scan, et l’écran dit pourquoi', async () => {
    const fixture = await toursFixture()
    await serve(fixture, 'B-2', 'OSP2', 'loaded')
    await open(fixture)

    await fireEvent.press(screen.getByTestId('line-B-2'))
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-2 est « Chargé » : il ne se prépare plus.')
    expect(screen.queryByTestId('prepare-save')).toBeNull()

    await scan('B-2')
    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis B-2 est « Chargé » : il ne se prépare plus.')
    expect(await fixture.outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('un colis retourné se re-prépare', async () => {
    const fixture = await toursFixture()
    await serve(fixture, 'B-2', 'OSP2', 'returned')
    await open(fixture)

    await fireEvent.press(screen.getByTestId('line-B-2'))
    await fireEvent.press(screen.getByTestId('status-prepared'))
    await fireEvent.press(screen.getByTestId('prepare-save'))

    expect(await screen.findByText('1/3 prêts')).toBeOnTheScreen()
    expect((await fixture.outbox.nextBatch(5))[0].payload).toMatchObject({ status: 'prepared', expectedStatus: 'returned' })
  })

  it('cache d’avant `settings.prepare` : rien n’est offert, ni au toucher, ni au scan, en attendant la synchronisation', async () => {
    const fixture = await toursFixture(undefined, (db) => db.run("UPDATE referentials SET data = json_remove(data, '$.settings.prepare')"))
    await open(fixture)

    expect(screen.getByTestId('prepare-not-configured')).toHaveTextContent('La préparation n’est pas à jour sur cet appareil : synchronisez.')

    await fireEvent.press(screen.getByTestId('line-B-1'))
    expect(screen.queryByTestId('prepare-save')).toBeNull()

    await scan('B-1')
    expect(screen.queryByTestId('prepare-save')).toBeNull()
    expect(await fixture.outbox.counts()).toMatchObject({ pending: 0 })
  })
})
