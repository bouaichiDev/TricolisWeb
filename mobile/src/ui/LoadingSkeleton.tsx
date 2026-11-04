import { useEffect, useState } from 'react'
import { Animated, StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'

import { radius, spacing, usePalette } from './theme'

interface LoadingSkeletonProps {
  /** Autant que l'écran en attend, sans chercher l'exact. */
  rows?: number
  /** `card` : deux lignes et un cadre ; `row` : une ligne d'icône et de texte. */
  variant?: 'row' | 'card'
  label?: string
  testID?: string
}

/** Une lecture sur l'appareil en cours : la forme de ce qui arrive plutôt qu'un indicateur seul. */
export function LoadingSkeleton({ rows = 3, variant = 'row', label = fr.ui.loading, testID = 'loading-skeleton' }: LoadingSkeletonProps) {
  const palette = usePalette()
  const [opacity] = useState(() => new Animated.Value(1))

  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
    ]))
    animation.start()
    return () => animation.stop()
  }, [opacity])

  const bone = { backgroundColor: palette.surfaceAlt }
  const frame = variant === 'card' ? [styles.card, { backgroundColor: palette.surface, borderColor: palette.border }] : styles.row

  return (
    <Animated.View accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }} style={[styles.root, { opacity }]} testID={testID}>
      {Array.from({ length: rows }, (_, index) => (
        <View key={index} style={frame} testID={`${testID}-row`}>
          {variant === 'row' ? <View style={[styles.dot, bone]} /> : null}
          <View style={styles.lines}>
            <View style={[styles.line, styles.wide, bone]} />
            <View style={[styles.line, styles.narrow, bone]} />
          </View>
        </View>
      ))}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  dot: { width: 28, height: 28, borderRadius: radius.pill },
  lines: { flex: 1, gap: spacing.sm },
  line: { height: 10, borderRadius: radius.xs },
  wide: { width: '70%' },
  narrow: { width: '45%' },
})
