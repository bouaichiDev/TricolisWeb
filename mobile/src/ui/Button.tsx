import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { control, type Palette, radius, spacing, type, usePalette } from './theme'
import { Text } from './Text'

export type ButtonVariant = 'primary' | 'secondary' | 'tertiary' | 'danger' | 'plate'

interface ButtonProps {
  label: string
  onPress: () => void
  /** Une seule `primary` par écran : le reste en `secondary`, `tertiary` ou dans une feuille. */
  variant?: ButtonVariant
  /** `lg` : l'action principale sous le pouce. `md` : 48 pt. `sm` : 40 pt à l'œil, 48 pt au doigt, pour les listes denses. */
  size?: 'sm' | 'md' | 'lg'
  icon?: IconName
  /** Largeur du libellé au lieu de celle du parent : ne pas tout étirer. */
  inline?: boolean
  busy?: boolean
  disabled?: boolean
  testID?: string
  /** Lu par le lecteur d'écran quand le libellé seul est ambigu (plusieurs « Décharger » à l'écran). */
  accessibilityLabel?: string
}

const colorsOf = (palette: Palette, variant: ButtonVariant) => ({
  primary: { background: palette.primary, color: palette.onPrimary, border: palette.primary },
  secondary: { background: palette.surface, color: palette.text, border: palette.borderStrong },
  tertiary: { background: 'transparent', color: palette.primary, border: 'transparent' },
  danger: { background: palette.danger, color: palette.onDanger, border: palette.danger },
  plate: { background: palette.onAnthracite, color: palette.anthracite, border: palette.onAnthracite },
}[variant])

export function Button({ label, onPress, variant = 'primary', size = 'md', icon, inline = false, busy = false, disabled = false, testID, accessibilityLabel }: ButtonProps) {
  const palette = usePalette()
  const inactive = disabled || busy
  const { background, color, border } = colorsOf(palette, variant)

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      hitSlop={size === 'sm' ? control.hitSlopSm : undefined}
      style={({ pressed }) => [
        styles.button,
        { minHeight: control[size], backgroundColor: background, borderColor: border, opacity: disabled ? 0.55 : pressed ? 0.8 : 1 },
        inline && styles.inline,
      ]}
    >
      {busy ? <ActivityIndicator color={color} /> : (
        <View style={styles.content}>
          {icon ? <Icon name={icon} size={18} color={color} /> : null}
          <Text style={[styles.label, size === 'lg' && styles.labelLarge, { color }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: { borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  inline: { alignSelf: 'flex-start' },
  content: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, flexShrink: 1 },
  label: { ...type.label, flexShrink: 1, textAlign: 'center' },
  labelLarge: { ...type.heading },
})
