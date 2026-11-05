import { StyleSheet, View } from 'react-native'

import { family, radius, spacing, type Tone, toneColors, type, usePalette } from './theme'
import { Text } from './Text'

interface ProgressIndicatorProps {
  value: number
  total: number
  /** Ce qu'on compte (« Colis chargés »). */
  label?: string
  /** Par défaut, le bleu : le vert est réservé à ce qui est confirmé. */
  tone?: Tone
  testID?: string
}

/** Un avancement chiffré : toujours les deux nombres, la barre n'est qu'un repère. Sans total, 0 %. */
export function ProgressIndicator({ value, total, label, tone, testID }: ProgressIndicatorProps) {
  const palette = usePalette()
  const ratio = total > 0 ? Math.min(Math.max(value / total, 0), 1) : 0
  const color = tone ? toneColors(palette, tone).foreground : palette.primary
  const count = `${value} / ${total}`

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: total, now: value, text: count }}
      style={styles.root}
      testID={testID}
    >
      <View style={styles.texts}>
        {label ? <Text style={[styles.label, { color: palette.muted }]}>{label}</Text> : null}
        <Text style={[styles.count, { color: palette.text }]}>{count}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: palette.surfaceAlt }]}>
        <View style={[styles.fill, { backgroundColor: color, width: `${ratio * 100}%` }]} testID={testID ? `${testID}-fill` : undefined} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: spacing.xs },
  texts: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.sm },
  label: { ...type.small, flexShrink: 1 },
  count: { ...type.small, fontFamily: family.condensedSemibold },
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
})
