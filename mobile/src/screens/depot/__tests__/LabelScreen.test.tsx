import { fireEvent, render, screen } from '@testing-library/react-native'

import { bluetoothAdapter, systemAdapter } from '@/labels/adapters'
import { LABEL_FORMATS, type LabelContent } from '@/labels/document'
import { AppProvider } from '@/runtime/AppProvider'
import { fakeServices, profile } from '@/testing/fakeServices'

import { LabelScreen } from '../LabelScreen'

const CONTENT: LabelContent = { kind: 'package', subjectId: 'KB-1', code: 'B-1', title: 'Colis', lines: ['IKEA', 'Commande CMD-42'] }

async function open(fail = false) {
  const recorded: unknown[][] = []
  const sent: string[] = []
  const fake = fakeServices({
    outcomes: [{ kind: 'ok', token: 't', profile: profile({ permissions: ['mobile.depot.access', 'receptions.view', 'packages.store'] }) }],
    labelContent: async () => CONTENT,
    printers: [systemAdapter(async (html) => { if (fail) throw new Error('Service d’impression indisponible'); sent.push(html) }, LABEL_FORMATS), bluetoothAdapter],
    labelHistory: { record: async (...args: unknown[]) => { recorded.push(args); return 'op' } } as never,
  })
  await fake.session.login({ email: 'sara@test', password: 'password' })
  await render(<AppProvider services={fake.services}><LabelScreen kind="package" id="KB-1" depotId="D1" /></AppProvider>)
  await screen.findByTestId('label-preview')
  return { recorded, sent }
}

describe('étiquette', () => {
  it('montre l’aperçu avec le code résolu partout, et trace une réimpression pour code-barres abîmé', async () => {
    const { recorded, sent } = await open()

    expect(screen.getByTestId('label-code')).toHaveTextContent('B-1')
    await fireEvent.press(screen.getByTestId('label-reason-damaged_barcode'))
    await fireEvent.press(screen.getByTestId('label-print'))

    expect(await screen.findByText('Étiquette remise à l’impression Android : vérifiez qu’elle est sortie.')).toBeOnTheScreen()
    expect(sent).toHaveLength(1)
    expect(recorded[0].slice(2)).toEqual(['100x50', 'damaged_barcode', 'system', 'dispatched'])
  })

  it('dit pourquoi le Bluetooth direct est indisponible, sans proposer d’imprimer', async () => {
    await open()

    await fireEvent.press(screen.getByTestId('label-destination-bluetooth'))
    expect(screen.getByTestId('label-unavailable')).toHaveTextContent(/Modèle d’imprimante non communiqué/)
    expect(screen.getByTestId('label-print')).toBeDisabled()
  })

  it('trace un échec réel, avec sa raison', async () => {
    const { recorded } = await open(true)

    await fireEvent.press(screen.getByTestId('label-print'))
    expect(await screen.findByText('Impression impossible : Service d’impression indisponible')).toBeOnTheScreen()
    expect(recorded[0].slice(4)).toEqual(['system', 'failed', 'Service d’impression indisponible'])
  })
})
