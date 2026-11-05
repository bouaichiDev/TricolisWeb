import { fireEvent, render, screen } from '@testing-library/react-native'

import { Chip, ScanResult, StatTile } from '@/ui'

describe('retour d’un scan', () => {
  it('le code, le titre, le message et l’étape : une opération en attente n’a jamais l’air confirmée', async () => {
    await render(<ScanResult tone="info" title="Reçu" code="B-1" message="Détail" stage="device" messageTestID="message" testID="box" />)

    expect(screen.getByText('B-1')).toBeOnTheScreen()
    expect(screen.getByTestId('message')).toHaveTextContent('Détail')
    expect(screen.getByText('Enregistré sur l’appareil')).toBeOnTheScreen()
  })

  it('ce qui manque ne s’affiche pas', async () => {
    await render(<ScanResult tone="danger" title="Inconnu" testID="box" />)

    expect(screen.getByTestId('box')).toHaveTextContent('Inconnu')
    expect(screen.queryByText('Enregistré sur l’appareil')).toBeNull()
  })
})

describe('compteur du tableau de bord', () => {
  it('sans valeur, aucun nombre : jamais un zéro inventé', async () => {
    const onPress = jest.fn()
    await render(<StatTile label="Réceptions" icon="inbox" onPress={onPress} testID="tile" />)

    expect(screen.getByTestId('tile')).toHaveTextContent('Réceptions')
    await fireEvent.press(screen.getByTestId('tile'))
    expect(onPress).toHaveBeenCalled()
  })

  it('un vrai zéro se montre', async () => {
    await render(<StatTile label="Réceptions" icon="inbox" value={0} detail="0 colis" onPress={jest.fn()} testID="tile" />)

    expect(screen.getByTestId('tile')).toHaveTextContent('0Réceptions0 colis')
  })
})

describe('choix', () => {
  it('dit son état au lecteur d’écran', async () => {
    const onPress = jest.fn()
    await render(<Chip label="Intact" selected onPress={onPress} testID="chip" />)

    expect(screen.getByTestId('chip')).toBeSelected()
    await fireEvent.press(screen.getByTestId('chip'))
    expect(onPress).toHaveBeenCalled()
  })
})
