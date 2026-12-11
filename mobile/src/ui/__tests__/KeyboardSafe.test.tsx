import { render, screen, within } from '@testing-library/react-native'
import { Text } from 'react-native'

import { ActionRow, FormSheet, ListScreen, Screen } from '..'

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

  it('une feuille agit du premier appui, clavier ouvert, et ses gestes restent au-dessus du clavier', async () => {
    await render(
      <FormSheet visible title="Constat" onClose={() => undefined}>
        <Text>Formulaire</Text>
        <ActionRow><Text testID="action">Enregistrer</Text></ActionRow>
      </FormSheet>,
    )

    expect(screen.getByTestId('sheet-scroll').props.keyboardShouldPersistTaps).toBe('handled')
    expect(within(screen.getByTestId('sheet-scroll')).queryByTestId('action')).toBeNull()
    expect(within(screen.getByTestId('keyboard-safe')).getByTestId('action')).toBeTruthy()
  })
})
