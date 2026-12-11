import { Pressable, StyleSheet, useWindowDimensions, View } from 'react-native'

import { Icon } from './Icon'
import { radius, spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface ScanViewfinderProps {
  label: string
  hint?: string | null
  onPress: () => void
  testID?: string
}

const CORNERS = [
  { top: spacing.lg, left: spacing.lg, borderTopWidth: 3, borderLeftWidth: 3 },
  { top: spacing.lg, right: spacing.lg, borderTopWidth: 3, borderRightWidth: 3 },
  { bottom: spacing.lg, left: spacing.lg, borderBottomWidth: 3, borderLeftWidth: 3 },
  { bottom: spacing.lg, right: spacing.lg, borderBottomWidth: 3, borderRightWidth: 3 },
] as const

/** Le viseur qui ouvre la caméra : l'action reine d'un écran de scan, sous le pouce, reconnaissable sans lire. */
export function ScanViewfinder({ label, hint, onPress, testID }: ScanViewfinderProps) {
  const palette = usePalette()
  const { height } = useWindowDimensions()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.frame, { minHeight: Math.max(230, Math.round(height * 0.5)), backgroundColor: palette.anthracite, opacity: pressed ? 0.85 : 1 }]}
    >
      {CORNERS.map((corner, index) => <View key={index} style={[styles.corner, corner, { borderColor: palette.signal }]} />)}
      <Icon name="camera" size={34} color={palette.onAnthracite} />
      <Text style={[type.heading, { color: palette.onAnthracite }]}>{label}</Text>
      {hint ? <Text style={[type.small, styles.hint, { color: palette.plateMuted }]}>{hint}</Text> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.lg, alignItems: 'center', justifyContent: 'center', gap: spacing.sm, padding: spacing.xxl },
  corner: { position: 'absolute', width: 34, height: 34, borderRadius: radius.xs },
  hint: { textAlign: 'center' },
})
