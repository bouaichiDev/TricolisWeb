import { StyleSheet, View } from 'react-native'

import { radius, spacing, usePalette } from './theme'

/** Au-delà, les segments ne se lisent plus : la barre reste, en proportion. */
const MAX_SEGMENTS = 24

interface RouteBarProps {
  /** Étapes franchies (arrêts terminés). */
  done: number
  total: number
  /** Sur la plaque anthracite. */
  onPlate?: boolean
  /** Dit ce que la barre montre : elle n'est lue que par les lecteurs d'écran. */
  accessibilityLabel: string
  testID?: string
}

/**
 * La route d'une tournée : un segment par arrêt. Fait, prochain, à venir se lisent sans chiffre ; le
 * chiffre reste écrit à côté, jamais remplacé par la couleur seule.
 */
export function RouteBar({ done, total, onPlate = false, accessibilityLabel, testID }: RouteBarProps) {
  const palette = usePalette()
  const count = Math.min(total, MAX_SEGMENTS)
  const filled = total === 0 ? 0 : Math.round((Math.min(done, total) / total) * count)
  const colors = onPlate
    ? { done: palette.signal, next: palette.onAnthracite, rest: palette.plateRest }
    : { done: palette.primary, next: palette.borderStrong, rest: palette.surfaceAlt }

  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={accessibilityLabel} style={styles.bar} testID={testID}>
      {Array.from({ length: count }, (_, index) => (
        <View
          key={index}
          style={[styles.segment, { backgroundColor: index < filled ? colors.done : index === filled ? colors.next : colors.rest }]}
        />
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', gap: spacing.xs },
  segment: { flex: 1, height: 6, borderRadius: radius.xs },
})
