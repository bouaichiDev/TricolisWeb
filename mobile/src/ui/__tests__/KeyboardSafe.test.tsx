import { render, screen, within } from '@testing-library/react-native'
import { Text } from 'react-native'

import { ListScreen, Screen, SheetScroll } from '..'

/** Le rendu réel (bouton derrière le clavier, Android 15) se voit sur appareil : ici, la structure qui l'évite. */
describe('le clavier ne cache pas les actions', () => {
  it('le pied d’un écran remonte avec le clavier', async () => {
    await render(<Screen title="Connexion" footer={<Text testID="action">Se connecter</Text>}><Text>Champ</Text></Screen>)

    expect(within(screen.getByTestId('keyboard-safe')).getByTestId('action')).toBeTruthy()
  })

  it('le pied d’une liste aussi', async () => {
    await render(<ListScreen title="Liste" data={[]} keyExtractor={String} renderItem={() => null} footer={<Text testID="action">Clore</Text>} />)

    expect(within(screen.getByTestId('keyboard-safe')).getByTestId('action')).toBeTruthy()
  })

  it('une feuille agit du premier appui, clavier ouvert', async () => {
    await render(<SheetScroll testID="sheet"><Text>Formulaire</Text></SheetScroll>)

    expect(screen.getByTestId('sheet').props.keyboardShouldPersistTaps).toBe('handled')
  })
})
