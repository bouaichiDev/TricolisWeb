import { Pressable, StyleSheet, View } from 'react-native'

import { Icon } from './Icon'
import { radius, spacing, touchTarget, type, usePalette } from './theme'
import { Text } from './Text'

interface CheckRowProps {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  testID?: string
}

/** Une case à cocher sur toute la largeur : elle se lit comme une option, pas comme un champ à remplir. */
export function CheckRow({ label, checked, onChange, testID }: CheckRowProps) {
  const palette = usePalette()

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={() => onChange(!checked)}
      testID={testID}
      style={({ pressed }) => [styles.row, { opacity: pressed ? 0.7 : 1 }]}
    >
      <View style={[styles.box, { backgroundColor: checked ? palette.primary : palette.surface, borderColor: checked ? palette.primary : palette.muted }]}>
        {checked ? <Icon name="check" size={18} color={palette.onPrimary} /> : null}
      </View>
      <Text style={[type.body, styles.label, { color: palette.text }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget },
  box: { width: 26, height: 26, borderWidth: 2, borderRadius: radius.xs, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1 },
})
