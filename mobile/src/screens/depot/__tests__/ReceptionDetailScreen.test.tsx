import { fireEvent, render, screen } from '@testing-library/react-native'

import { fr } from '@/i18n/fr'
import { EntityCache } from '@/offline/cache'
import { AppProvider } from '@/runtime/AppProvider'
import { depotFixture } from '@/testing/depotFixture'

import { ReceptionDetailScreen } from '../ReceptionDetailScreen'

jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: false }, jest.fn()] }))
jest.mock('@/runtime/photos', () => ({ storePhoto: jest.fn() }))
jest.mock('@/ui/SignaturePad', () => {
  const { Pressable } = jest.requireActual<typeof import('react-native')>('react-native')
  return {
    SignaturePad: ({ onSigned }: { onSigned: (photo: { path: string; sha256: string }) => void }) => (
      <Pressable testID="capture-signature" onPress={() => onSigned({ path: 'file:///signature.png', sha256: 'a'.repeat(64) })} />
    ),
  }
})

async function open(permissions?: string[]) {
  const fixture = await depotFixture(permissions)
  await render(<AppProvider services={fixture.services}><ReceptionDetailScreen id="R1" /></AppProvider>)
  await screen.findByText('IKEA-45879')
  return fixture
}

async function scan(code: string) {
  await fireEvent.changeText(screen.getByTestId('scan-field'), code)
  await fireEvent(screen.getByTestId('scan-field'), 'submitEditing')
}

describe('réception au dépôt', () => {
  it('scanne un colis attendu, exige la cause d’un dommage (et un commentaire pour « Autre »), puis le montre en attente', async () => {
    const { outbox } = await open()

    await fireEvent.press(screen.getByTestId('scan-mode-detail'))
    await scan('b-1')
    expect(screen.getByText('Constat du colis B-1')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('condition-damaged'))
    expect(screen.getByTestId('cause-anomaly-hint')).toHaveTextContent('Une anomalie « endommagé » sera ouverte pour le responsable.')
    await fireEvent.press(screen.getByTestId('check-save'))
    expect(screen.getByTestId('check-error')).toHaveTextContent('Choisissez la cause du dommage.')

    await fireEvent.press(screen.getByTestId('cause-other'))
    expect(screen.queryByTestId('check-error')).toBeNull()
    expect(screen.getByLabelText('Commentaire obligatoire')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('check-save'))
    expect(screen.getByTestId('check-error')).toHaveTextContent('Précisez le dommage : le commentaire est obligatoire pour la cause « Autre ».')

    await fireEvent.changeText(screen.getByTestId('check-comment'), 'Carton enfoncé')
    expect(screen.queryByTestId('check-error')).toBeNull()
    await fireEvent.press(screen.getByTestId('check-save'))

    expect(await screen.findByText('En attente d’envoi')).toBeOnTheScreen()
    expect(screen.getByText('1 constat en attente d’envoi')).toBeOnTheScreen()
    expect(screen.getByTestId('anomaly-B-1')).toHaveTextContent('Une anomalie « endommagé » sera ouverte pour le responsable.')
    expect((await outbox.nextBatch(5))[0].payload).toMatchObject({ condition: 'damaged', causeCode: 'other', comment: 'Carton enfoncé' })
  })

  it('une cause précise se passe de commentaire', async () => {
    const { outbox } = await open()

    await fireEvent.press(screen.getByTestId('package-B-2'))
    await fireEvent.press(screen.getByTestId('condition-damaged'))
    await fireEvent.press(screen.getByTestId('cause-crushed'))
    expect(screen.queryByLabelText('Commentaire obligatoire')).toBeNull()
    await fireEvent.press(screen.getByTestId('check-save'))

    expect(await screen.findByTestId('anomaly-B-2')).toBeOnTheScreen()
    expect((await outbox.nextBatch(5))[0].payload).toMatchObject({ causeCode: 'crushed', comment: null })
  })

  it('montre sur la ligne l’anomalie servie par le serveur', async () => {
    const fixture = await depotFixture()
    await fixture.db.transaction((tx) => new EntityCache(fixture.db).applyRows(tx, { receptionPackages: [{
      id: 'PB-2', receptionId: 'R1', barcode: 'B-2', reference: null, description: null, presence: 'received', condition: 'damaged', status: 'checked',
      comment: null, checkedAt: '2026-11-13T08:00:00Z', version: 2, anomaly: { id: 'A1', type: 'damaged', label: 'Endommagé', status: 'open' },
    }] }, 'depot:DEP1'))
    await render(<AppProvider services={fixture.services}><ReceptionDetailScreen id="R1" /></AppProvider>)

    expect(await screen.findByTestId('anomaly-B-2')).toHaveTextContent('Anomalie ouverte : Endommagé')
    expect(screen.queryByTestId('anomaly-B-1')).toBeNull()
  })

  it('dit qu’un code ne fait pas partie de la réception', async () => {
    await open()

    await scan('F-1')

    expect(screen.getByTestId('scan-notice')).toHaveTextContent('Le colis F-1 ne fait pas partie de cette réception.')
  })

  it('montre un conflit avec les deux valeurs, et garde la valeur du serveur sur demande', async () => {
    const { services, outbox, runner } = await open()
    const reception = (await services.receptions.repository.detail('R1'))!
    const id = await services.receptions.commands.check(reception, reception.packages[1], { presence: 'received', condition: 'intact', comment: null })
    await outbox.record([{ operationId: id, result: 'conflict', code: 'conflict', current: { presence: 'missing', condition: 'unknown', version: 2 } }])
    await runner.sync()

    expect(await screen.findByText('Sur le serveur : Manquant')).toBeOnTheScreen()
    expect(screen.getByText('Votre constat : Reçu, Bon état')).toBeOnTheScreen()

    await fireEvent.press(screen.getByTestId('keep-B-2'))

    expect(screen.queryByText('Sur le serveur : Manquant')).toBeNull()
    expect(await outbox.counts()).toMatchObject({ conflict: 0, resolved: 1 })
  })

  it('refuse la clôture partielle sans permission dédiée', async () => {
    const { outbox } = await open(['mobile.depot.access', 'receptions.view', 'receptions.check', 'receptions.close'])

    await fireEvent.press(screen.getByTestId('close-open'))
    expect(screen.getByText('3 colis n’ont pas été constatés.')).toBeOnTheScreen()
    expect(screen.queryByTestId('close-full')).toBeNull()
    expect(screen.queryByTestId('close-partial')).toBeNull()
    expect(screen.getByTestId('close-partial-forbidden')).toBeOnTheScreen()
    expect(await outbox.nextBatch(5)).toEqual([])
  })

  it('enregistre la clôture partielle seulement après saisie du motif et signature', async () => {
    const { outbox } = await open(['mobile.depot.access', 'receptions.view', 'receptions.close', 'receptions.close_partial'])
    await fireEvent.press(screen.getByTestId('close-open'))
    await fireEvent.press(screen.getByTestId('close-partial'))
    expect(screen.getByTestId('close-error')).toHaveTextContent(fr.depotReception.close.reasonRequired)
    await fireEvent.changeText(screen.getByTestId('close-partial-reason'), 'Colis absent du quai')
    await fireEvent.press(screen.getByTestId('close-partial'))
    expect(screen.getByTestId('close-error')).toHaveTextContent(fr.depotReception.close.signatureRequired)
    expect(await outbox.nextBatch(5)).toEqual([])
    await fireEvent.press(screen.getByTestId('capture-signature'))
    await fireEvent.press(screen.getByTestId('close-partial'))

    expect(await screen.findByText('Clôture enregistrée : elle partira à la prochaine synchronisation.')).toBeOnTheScreen()
    const operations = await outbox.forTarget(undefined, { type: 'reception', id: 'R1' }, ['pending'])
    expect(operations).toHaveLength(1)
    expect(operations[0]).toMatchObject({
      type: 'reception.close',
      payload: { partial: true, reason: 'Colis absent du quai', signatureSha256: 'a'.repeat(64) },
    })
    expect(await outbox.nextBatch(5)).toEqual([])
  })

  it('une clôture en attente arrête les constats ; en conflit, elle se montre et se tranche', async () => {
    const { services, outbox, runner } = await open(['mobile.depot.access', 'receptions.view', 'receptions.check', 'receptions.close'])
    const close = await services.receptions.commands.close((await services.receptions.repository.detail('R1'))!, true)
    await runner.sync()

    expect(await screen.findByText('Clôture en attente d’envoi : la réception ne prend plus de constat.')).toBeOnTheScreen()
    expect(screen.queryByTestId('scan-field')).toBeNull()
    expect(screen.queryByTestId('close-open')).toBeNull()

    await outbox.record([{ operationId: close, result: 'conflict', code: 'conflict', message: 'Cette réception a changé depuis votre décision.', current: { status: 'in_progress', version: 3 } }])
    await runner.sync()

    expect(await screen.findByText('Cette réception a changé depuis votre décision.')).toBeOnTheScreen()
    expect(screen.getByText('Sur le serveur : En cours')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('keep-close'))

    expect(screen.queryByTestId('keep-close')).toBeNull()
    expect(await outbox.counts()).toMatchObject({ conflict: 0, resolved: 1 })
  })

  it('cache la clôture à un agent sans ce droit', async () => {
    await open()

    expect(screen.queryByTestId('close-open')).toBeNull()
  })
})
