import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native'

import { font, radius, spacing, touchTarget, usePalette } from './theme'

interface ButtonProps {
  label: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'danger'
  busy?: boolean
  disabled?: boolean
  testID?: string
  /** Lu par le lecteur d'écran quand le libellé seul est ambigu (plusieurs « Décharger » à l'écran). */
  accessibilityLabel?: string
}

export function Button({ label, onPress, variant = 'primary', busy = false, disabled = false, testID, accessibilityLabel }: ButtonProps) {
  const palette = usePalette()
  const inactive = disabled || busy
  const background = variant === 'primary' ? palette.primary : variant === 'danger' ? palette.danger : palette.surface
  const color = variant === 'secondary' ? palette.text : palette.onPrimary

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: background, borderColor: palette.border, opacity: inactive ? 0.6 : pressed ? 0.85 : 1 },
        variant === 'secondary' && styles.outlined,
      ]}
    >
      {busy ? <ActivityIndicator color={color} /> : <Text style={[styles.label, { color }]}>{label}</Text>}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  button: { minHeight: touchTarget, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  outlined: { borderWidth: 1 },
  label: { fontSize: font.body, fontWeight: '600' },
})
