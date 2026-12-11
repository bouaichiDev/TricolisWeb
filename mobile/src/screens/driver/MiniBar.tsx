import { StyleSheet, View } from 'react-native'

import { radius, usePalette } from '@/ui'

/** Une barre seule, quand les chiffres sont déjà écrits à côté. Décorative : le texte porte le sens. */
export function MiniBar({ value, total }: { value: number; total: number }) {
  const palette = usePalette()
  const ratio = total > 0 ? Math.min(Math.max(value / total, 0), 1) : 0

  return (
    <View style={[styles.track, { backgroundColor: palette.surfaceAlt }]}>
      <View style={[styles.fill, { backgroundColor: palette.primary, width: `${ratio * 100}%` }]} />
    </View>
  )
}

const styles = StyleSheet.create({
  track: { height: 6, borderRadius: radius.pill, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
})
