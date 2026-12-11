import { fireEvent, render, screen } from '@testing-library/react-native'

import { AppProvider } from '@/runtime/AppProvider'
import { depotFixture } from '@/testing/depotFixture'

import { ReceptionDetailScreen } from '../ReceptionDetailScreen'

jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))

const AGENT = ['mobile.depot.access', 'receptions.view', 'receptions.check']

async function open(permissions: string[]) {
  const fixture = await depotFixture(permissions)
  await render(<AppProvider services={fixture.services}><ReceptionDetailScreen id="R1" /></AppProvider>)
  await screen.findByText('IKEA-45879')
  await fireEvent.press(screen.getByTestId('package-B-1'))
  return fixture
}

describe('refus d’un colis en réception', () => {
  it('ne propose « Refusé » qu’avec le droit `receptions.refuse`', async () => {
    await open(AGENT)

    expect(screen.getByTestId('condition-damaged')).toBeOnTheScreen()
    expect(screen.queryByTestId('condition-refused')).toBeNull()
  })

  it('exige le motif du refus, dit que le colis n’entre pas au dépôt, puis l’envoie', async () => {
    const { outbox } = await open([...AGENT, 'receptions.refuse'])

    await fireEvent.press(screen.getByTestId('condition-refused'))
    expect(screen.getByTestId('refusal-hint')).toHaveTextContent('Le colis refusé n’entre pas au dépôt : il ne se range pas.')
    expect(screen.getByLabelText('Motif du refus (obligatoire)')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('check-save'))
    expect(screen.getByTestId('check-error')).toHaveTextContent('Indiquez le motif du refus (3 caractères au moins).')

    await fireEvent.changeText(screen.getByTestId('check-comment'), 'Destinataire inconnu')
    await fireEvent.press(screen.getByTestId('check-save'))

    expect(await screen.findByText('En attente d’envoi')).toBeOnTheScreen()
    expect((await outbox.nextBatch(5))[0].payload).toMatchObject({ presence: 'received', condition: 'refused', comment: 'Destinataire inconnu' })
  })
})
