import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native'

import { AppProvider } from '@/runtime/AppProvider'
import { depotFixture } from '@/testing/depotFixture'

import { ReceptionDetailScreen } from '../ReceptionDetailScreen'
import { ReceptionListScreen } from '../ReceptionListScreen'

const mockPush = jest.fn()
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }))
const mockCamera: { onBarcodeScanned?: (scan: { data: string }) => void } = {}
jest.mock('expo-camera', () => ({
  CameraView: (props: typeof mockCamera) => { mockCamera.onBarcodeScanned = props.onBarcodeScanned; return null },
  useCameraPermissions: () => [{ granted: true }, jest.fn()],
}))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

type Props = Partial<Parameters<typeof ReceptionDetailScreen>[0]>

async function open(permissions?: string[], props: Props = {}) {
  const fixture = await depotFixture(permissions)
  await render(<AppProvider services={fixture.services}><ReceptionDetailScreen id="R1" {...props} /></AppProvider>)
  await screen.findByText('IKEA-45879')
  return fixture
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('scan rapide en réception', () => {
  it('un colis attendu se constate d’un geste : reçu, intact, sans fiche, et jamais présenté comme confirmé', async () => {
    const { outbox } = await open()

    await scan('b-1')

    expect(await screen.findByText('Enregistré sur l’appareil')).toBeOnTheScreen()
    const result = screen.getByTestId('scan-result')
    expect(within(result).getByText('B-1')).toBeOnTheScreen()
    expect(within(result).getByText('Reçu, Bon état')).toBeOnTheScreen()
    expect(screen.queryByTestId('check-save')).toBeNull()
    const [operation] = await outbox.nextBatch(5)
    expect(operation).toMatchObject({ type: 'reception.package.check', payload: { receptionPackageId: 'PB-1', presence: 'received', condition: 'intact', comment: null } })
    // Le champ reste là, prêt pour le suivant.
    expect(screen.getByTestId('scan-field').props.value).toBe('')
  })

  it('enchaîne : un second scan du même colis n’écrit rien de plus et le dit', async () => {
    const { outbox } = await open()

    await scan('B-1')
    await screen.findByText('Enregistré sur l’appareil')
    await screen.findByText('En attente d’envoi')
    await scan('B-1')

    expect(await screen.findByText('Déjà constaté')).toBeOnTheScreen()
    expect(await outbox.counts()).toMatchObject({ pending: 1 })
  })

  it('un problème se signale d’un geste sur le dernier colis : la fiche s’ouvre sur un colis abîmé', async () => {
    const { outbox } = await open()

    await scan('B-1')
    await fireEvent.press(await screen.findByTestId('scan-report'))
    expect(screen.getByText('Constat du colis B-1')).toBeOnTheScreen()
    expect(screen.getByTestId('condition-damaged')).toBeSelected()

    await fireEvent.press(screen.getByTestId('cause-crushed'))
    await fireEvent.changeText(screen.getByTestId('check-comment'), 'Carton enfoncé')
    await fireEvent.press(screen.getByTestId('check-save'))

    expect(await within(await screen.findByTestId('scan-result')).findByText('Reçu, Endommagé')).toBeOnTheScreen()
    const batch = await outbox.nextBatch(5)
    expect(batch.at(-1)).toMatchObject({ payload: { condition: 'damaged', causeCode: 'crushed', comment: 'Carton enfoncé' } })
  })

  it('un colis manquant se déclare depuis la liste', async () => {
    const { outbox } = await open()

    await fireEvent.press(screen.getByTestId('package-B-3'))
    await fireEvent.press(screen.getByTestId('presence-missing'))
    await fireEvent.press(screen.getByTestId('check-save'))

    expect((await outbox.nextBatch(5))[0]).toMatchObject({ payload: { presence: 'missing', condition: 'unknown' } })
    await fireEvent.press(await screen.findByTestId('filter-issues'))
    expect(screen.getByTestId('package-B-3')).toBeOnTheScreen()
    expect(screen.queryByTestId('package-B-1')).toBeNull()
  })

  it('« à constater » ne garde que ce qui reste', async () => {
    await open()

    await scan('B-1')
    await screen.findByText('En attente d’envoi')
    await fireEvent.press(screen.getByTestId('filter-todo'))

    expect(screen.queryByTestId('package-B-1')).toBeNull()
    expect(screen.getByTestId('package-B-2')).toBeOnTheScreen()
  })

  it('un refus `too_old` se lit clairement sur le colis, qui se reconstate', async () => {
    const { services, outbox, runner } = await open()
    const reception = (await services.receptions.repository.detail('R1'))!
    const id = await services.receptions.commands.check(reception, reception.packages[0], { presence: 'received', condition: 'intact', comment: null })
    await outbox.record([{ operationId: id, result: 'rejected', code: 'too_old', message: 'Cette opération est trop ancienne.' }])
    await runner.sync()

    expect(await screen.findByText(/^Constat refusé par le serveur : Opération trop ancienne/)).toBeOnTheScreen()
  })

  it('sans le droit de constater : ni champ, ni fiche, la liste se lit', async () => {
    await open(['mobile.depot.access', 'receptions.view'])

    expect(screen.queryByTestId('scan-field')).toBeNull()
    expect(screen.queryByTestId('scan-mode-fast')).toBeNull()
    await fireEvent.press(screen.getByTestId('filter-all'))
    expect(screen.getByTestId('package-B-1')).toBeOnTheScreen()
  })

  it('sans `receptions.view` : l’écran le dit au lieu d’un vide trompeur', async () => {
    const fixture = await depotFixture(['mobile.depot.access'])
    await render(<AppProvider services={fixture.services}><ReceptionDetailScreen id="R1" /></AppProvider>)

    expect(await screen.findByTestId('receptions-no-access')).toBeOnTheScreen()
  })

  it('la liste non plus', async () => {
    const fixture = await depotFixture(['mobile.depot.access'])
    await render(<AppProvider services={fixture.services}><ReceptionListScreen /></AppProvider>)

    expect(await screen.findByTestId('receptions-no-access')).toBeOnTheScreen()
    expect(screen.queryByTestId('reception-search')).toBeNull()
  })

  it('venu du scanner : la fiche du code s’ouvre, rien n’est écrit sans l’agent', async () => {
    const { outbox } = await open(undefined, { initialCode: 'B-2' })

    expect(screen.getByText('Constat du colis B-2')).toBeOnTheScreen()
    expect(await outbox.counts()).toMatchObject({ pending: 0 })
  })

  it('le retour d’écran : la flèche de l’en-tête', async () => {
    const onBack = jest.fn()
    await open(undefined, { onBack })

    await fireEvent.press(screen.getByTestId('header-back'))
    expect(onBack).toHaveBeenCalled()
  })

  it('à la caméra : la vue reste ouverte, le code vu en boucle ne compte qu’une fois', async () => {
    const { outbox } = await open()

    await fireEvent.press(screen.getByTestId('reception-camera'))
    await act(async () => { mockCamera.onBarcodeScanned!({ data: 'B-1' }) })
    await waitFor(async () => expect(await outbox.counts()).toMatchObject({ pending: 1 }))
    await screen.findByText('En attente d’envoi')
    // Relu en boucle : le capteur revoit le même code, la vue l’ignore au lieu de répondre « déjà constaté ».
    await act(async () => { mockCamera.onBarcodeScanned!({ data: 'B-1' }) })
    expect(screen.queryByText('Déjà constaté')).toBeNull()
    await act(async () => { mockCamera.onBarcodeScanned!({ data: 'B-2' }) })

    await waitFor(async () => expect(await outbox.counts()).toMatchObject({ pending: 2 }))
  })
})
