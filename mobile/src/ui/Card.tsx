import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View, type ViewStyle } from 'react-native'

import { radius, shadow, spacing, type Tone, toneColors, usePalette } from './theme'

interface CardProps {
  children: ReactNode
  /** Toute la carte devient un bouton. */
  onPress?: () => void
  /** Un bord de couleur pour ce qui demande de l'attention ; `neutral` : le bord ordinaire. */
  tone?: Tone
  /** Sans marge : pour une carte de `ListRow`. */
  flush?: boolean
  accessibilityLabel?: string
  style?: ViewStyle
  testID?: string
}

/** Une surface posée sur le fond. Hors liste, regroupe ce qui va ensemble. */
export function Card({ children, onPress, tone = 'neutral', flush = false, accessibilityLabel, style, testID }: CardProps) {
  const palette = usePalette()
  const borderColor = tone === 'neutral' ? palette.border : toneColors(palette, tone).foreground
  const base = [styles.card, { backgroundColor: palette.surface, borderColor }, flush ? styles.flush : null, style]

  if (!onPress) return <View style={base} testID={testID}>{children}</View>
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} testID={testID} style={({ pressed }) => [...base, pressed && styles.pressed]}>
      {children}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  card: { ...shadow.card, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md, gap: spacing.sm },
  flush: { padding: 0, gap: 0, overflow: 'hidden' },
  pressed: { opacity: 0.8 },
})
