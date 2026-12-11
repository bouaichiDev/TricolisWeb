import { fireEvent, render, screen } from '@testing-library/react-native'
import { Text } from 'react-native'

import { AppHeader, BottomNavigation, Card, ConfirmBottomSheet, ListRow, ListScreen, PhotoPicker, QuantityStepper, Screen, Section, TextField } from '..'

describe('en-tête', () => {
  it('écran racine : titre et symbole, pas de retour', async () => {
    await render(<AppHeader title="Profil" subtitle="Sara" brand />)

    expect(screen.getByRole('header', { name: 'Profil' })).toBeTruthy()
    expect(screen.getByText('Sara')).toBeOnTheScreen()
    expect(screen.getByLabelText('Tricolis')).toBeTruthy()
    expect(screen.queryByTestId('header-back')).toBeNull()
  })

  it('écran enfant : retour et actions, avec leur libellé', async () => {
    const onBack = jest.fn()
    const onSearch = jest.fn()
    await render(<AppHeader title="Tournée" onBack={onBack} actions={[{ icon: 'search', label: 'Rechercher', onPress: onSearch, testID: 'search' }]} />)

    await fireEvent.press(screen.getByTestId('header-back'))
    await fireEvent.press(screen.getByRole('button', { name: 'Rechercher' }))

    expect(onBack).toHaveBeenCalled()
    expect(onSearch).toHaveBeenCalled()
  })

  it('`Screen` et `ListScreen` le portent, et le passent', async () => {
    const onBack = jest.fn()
    await render(<><Screen title="A" onBack={onBack}><Text>x</Text></Screen><ListScreen title="B" data={[]} keyExtractor={String} renderItem={() => null} empty={<Text>Vide</Text>} /></>)

    expect(screen.getAllByTestId('app-header')).toHaveLength(2)
    expect(screen.getByText('Vide')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('header-back'))
    expect(onBack).toHaveBeenCalled()
  })

  it('un écran d’identité remplace l’en-tête fixe, et garde son titre', async () => {
    await render(<Screen title="Connexion" subtitle="Dépôt" hero={<Text>Logo</Text>}><Text>x</Text></Screen>)

    expect(screen.queryByTestId('app-header')).toBeNull()
    expect(screen.getByRole('header', { name: 'Connexion' })).toBeTruthy()
    expect(screen.getByText('Dépôt')).toBeOnTheScreen()
  })
})

describe('barre basse', () => {
  const items = [
    { key: 'home', label: 'Accueil', icon: 'home' },
    { key: 'scan', label: 'Scanner', icon: 'scan', emphasized: true },
    { key: 'profile', label: 'Profil', icon: 'user', badge: 3 },
    { key: 'stock', label: 'Stock', icon: 'boxes', badge: 0 },
  ] as const

  it('montre l’onglet actif, le scanner, et rend la main au choix', async () => {
    const onSelect = jest.fn()
    await render(<BottomNavigation items={items} activeKey="home" onSelect={onSelect} accessibilityLabel="Navigation" />)

    expect(screen.getByTestId('tab-home')).toBeSelected()
    expect(screen.getByTestId('tab-scan')).not.toBeSelected()
    await fireEvent.press(screen.getByTestId('tab-scan'))
    expect(onSelect).toHaveBeenCalledWith('scan')
  })

  it('la pastille ne s’affiche que s’il y a quelque chose', async () => {
    await render(<BottomNavigation items={items} activeKey={null} onSelect={jest.fn()} accessibilityLabel="Navigation" />)

    expect(screen.getByTestId('tab-profile-badge')).toHaveTextContent('3')
    expect(screen.queryByTestId('tab-stock-badge')).toBeNull()
  })
})

describe('structure', () => {
  it('section : titre, compte, action', async () => {
    const onPress = jest.fn()
    await render(<Section title="Journal" count={2} action={{ label: 'Tout voir', onPress, testID: 'all' }}><Text>x</Text></Section>)

    expect(screen.getByRole('header', { name: 'Journal' })).toBeTruthy()
    await fireEvent.press(screen.getByTestId('all'))
    expect(onPress).toHaveBeenCalled()
  })

  it('carte : un bouton seulement si elle mène quelque part', async () => {
    await render(<><Card testID="still"><Text>a</Text></Card><Card onPress={jest.fn()} tone="warning" testID="pressable"><Text>b</Text></Card></>)

    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.getByRole('button')).toHaveTextContent('b')
  })

  it('ligne : occupée, elle n’agit pas ; inactive non plus', async () => {
    const onPress = jest.fn()
    await render(<><ListRow title="Une" busy onPress={onPress} testID="one" /><ListRow title="Deux" disabled onPress={onPress} testID="two" /><ListRow title="Trois" subtitle="s" meta="m" icon="truck" onPress={onPress} testID="three" /></>)

    await fireEvent.press(screen.getByTestId('one'))
    await fireEvent.press(screen.getByTestId('two'))
    expect(onPress).not.toHaveBeenCalled()

    await fireEvent.press(screen.getByTestId('three'))
    expect(onPress).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('three')).toHaveTextContent('TroissM'.replace('M', 'm'))
  })
})

describe('saisie', () => {
  it('le champ garde son libellé et son testID, et dit l’erreur à la place de l’aide', async () => {
    const { rerender } = await render(<TextField label="Motif" hint="Aide" testID="field" icon="mail" />)
    expect(screen.getByText('Aide')).toBeOnTheScreen()
    expect(screen.getByTestId('field').props.accessibilityLabel).toBe('Motif')

    await rerender(<TextField label="Motif" hint="Aide" error="Obligatoire" testID="field" />)
    expect(screen.getByText('Obligatoire')).toBeOnTheScreen()
    expect(screen.queryByText('Aide')).toBeNull()
  })

  it('le compteur ne sort pas de ses bornes', async () => {
    const onChange = jest.fn()
    await render(<QuantityStepper label="Colis" value={2} min={2} max={3} onChange={onChange} testID="qty" />)

    expect(screen.getByTestId('qty-value')).toHaveTextContent('2')
    expect(screen.getByTestId('qty-minus')).toBeDisabled()
    await fireEvent.press(screen.getByTestId('qty-plus'))
    expect(onChange).toHaveBeenCalledWith(3)
  })

  it('le compteur arrêté au maximum n’ajoute plus', async () => {
    const onChange = jest.fn()
    await render(<QuantityStepper label="Colis" value={3} max={3} onChange={onChange} testID="qty" />)

    expect(screen.getByTestId('qty-plus')).toBeDisabled()
    await fireEvent.press(screen.getByTestId('qty-minus'))
    expect(onChange).toHaveBeenCalledWith(2)
  })

  it('les photos : le compte, l’ajout, le retrait, et plus d’ajout au plafond', async () => {
    const onAdd = jest.fn()
    const onRemove = jest.fn()
    const { rerender } = await render(<PhotoPicker label="Constat" required photos={[{ key: 'a' }]} max={2} onAdd={onAdd} onRemove={onRemove} error="Une photo manque" testID="photos" />)

    expect(screen.getByText('Constat (obligatoire)')).toBeOnTheScreen()
    expect(screen.getByText('1 / 2')).toBeOnTheScreen()
    expect(screen.getByText('Une photo manque')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('photos-add'))
    await fireEvent.press(screen.getByTestId('photos-remove-a'))
    expect(onAdd).toHaveBeenCalled()
    expect(onRemove).toHaveBeenCalledWith('a')

    await rerender(<PhotoPicker label="Constat" photos={[{ key: 'a' }, { key: 'b', uri: 'file:///p.jpg' }]} max={2} onAdd={onAdd} testID="photos" />)
    expect(screen.queryByTestId('photos-add')).toBeNull()
  })
})

describe('feuille de confirmation', () => {
  const props = { visible: true, title: 'Clore', message: 'Définitif', confirmLabel: 'Clore', testID: 'sheet' } as const

  it('confirme et annule', async () => {
    const onConfirm = jest.fn()
    const onCancel = jest.fn()
    await render(<ConfirmBottomSheet {...props} tone="danger" onConfirm={onConfirm} onCancel={onCancel}><Text>Motif</Text></ConfirmBottomSheet>)

    expect(screen.getByText('Motif')).toBeOnTheScreen()
    await fireEvent.press(screen.getByTestId('sheet-confirm'))
    await fireEvent.press(screen.getByTestId('sheet-cancel'))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('un geste en cours ne s’annule pas et ne repart pas', async () => {
    const onConfirm = jest.fn()
    const onCancel = jest.fn()
    await render(<ConfirmBottomSheet {...props} busy onConfirm={onConfirm} onCancel={onCancel} />)

    expect(screen.getByTestId('sheet-confirm')).toBeDisabled()
    expect(screen.getByTestId('sheet-cancel')).toBeDisabled()
    for (const button of screen.getAllByRole('button', { name: 'Annuler' })) await fireEvent.press(button)
    expect(onCancel).not.toHaveBeenCalled()
  })
})
