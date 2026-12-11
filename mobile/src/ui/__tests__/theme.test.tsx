import { render, screen } from '@testing-library/react-native'
import * as ReactNative from 'react-native'

import { Button, control, Icon, iconNames, palettes, type Palette, touchTarget, usePalette } from '..'
import { CONTROL_PAIRS, contrastRatio, TEXT_PAIRS } from '../contrast'

const failing = (palette: Palette, pairs: typeof TEXT_PAIRS, minimum: number) => pairs
  .map(([front, back]) => ({ pair: `${front} sur ${back}`, ratio: Number(contrastRatio(palette[front], palette[back]).toFixed(2)) }))
  .filter(({ ratio }) => ratio < minimum)

describe('contrastes', () => {
  it('la mesure sait dire non : valeurs WCAG connues', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 1)
    expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.48, 1)
    expect(contrastRatio('#FFFFFF', '#777777')).toBeLessThan(4.5)
    expect(failing(palettes.light, [['muted', 'muted']], 4.5)).toHaveLength(1)
  })

  it.each(Object.entries(palettes))('thème %s : les textes atteignent AA', (_name, palette) => {
    expect(failing(palette, TEXT_PAIRS, 4.5)).toEqual([])
  })

  it.each(Object.entries(palettes))('thème %s : les bords de contrôle atteignent 3:1', (_name, palette) => {
    expect(failing(palette, CONTROL_PAIRS, 3)).toEqual([])
  })
})

describe('jetons', () => {
  it('garde le bouton principal à 48 pt, et le petit à 48 pt de zone tactile', () => {
    expect(control.md).toBe(touchTarget)
    expect(control.sm + 2 * control.hitSlopSm).toBe(touchTarget)
  })

  it('le thème suit le réglage du système', async () => {
    const scheme = jest.spyOn(ReactNative, 'useColorScheme').mockReturnValue('dark')
    const Sample = () => <ReactNative.Text testID="color">{usePalette().background}</ReactNative.Text>
    await render(<Sample />)

    expect(screen.getByTestId('color')).toHaveTextContent(palettes.dark.background)
    scheme.mockRestore()
  })
})

describe('icônes', () => {
  it('le jeu nommé couvre les besoins, et chaque icône se rend', async () => {
    expect(iconNames.length).toBeGreaterThanOrEqual(40)
    expect(iconNames).toEqual(expect.arrayContaining(['truck', 'package', 'scan', 'map', 'clock', 'alert', 'check', 'camera']))

    await render(<>{iconNames.map((name) => <Icon key={name} name={name} />)}</>)

    expect(JSON.stringify(screen.toJSON()).match(/"RNSVGSvgView"/g)).toHaveLength(iconNames.length)
    expect(JSON.stringify(screen.toJSON())).toContain('RNSVGPath')
  })
})

describe('bouton', () => {
  it('annonce et bloque quand il travaille, et porte son libellé', async () => {
    const onPress = jest.fn()
    await render(<Button label="Valider" icon="check" busy onPress={onPress} testID="button" />)

    expect(screen.getByTestId('button')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Valider' })).toBeTruthy()
    expect(screen.queryByText('Valider')).toBeNull()
  })

  it.each(['primary', 'secondary', 'tertiary', 'danger'] as const)('variante %s : agit au toucher', async (variant) => {
    const onPress = jest.fn()
    const { fireEvent } = jest.requireActual('@testing-library/react-native')
    await render(<Button label="Agir" variant={variant} size="sm" inline icon="check" onPress={onPress} testID="button" />)

    await fireEvent.press(screen.getByTestId('button'))

    expect(screen.getByText('Agir')).toBeOnTheScreen()
    expect(onPress).toHaveBeenCalledTimes(1)
  })
})
