import { Pressable, StyleSheet } from 'react-native'

import { Icon, type IconName } from './Icon'
import { control, family, radius, spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface ChipProps {
  label: string
  selected: boolean
  onPress: () => void
  icon?: IconName
  testID?: string
}

/** Un choix parmi quelques-uns (état d'un colis, dépôt, filtre) : compact, 48 pt au doigt, jamais la seule couleur pour dire le choix. */
export function Chip({ label, selected, onPress, icon, testID }: ChipProps) {
  const palette = usePalette()
  const color = selected ? palette.onPrimary : palette.text

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      hitSlop={control.hitSlopSm}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.chip, { backgroundColor: selected ? palette.primary : palette.surface, borderColor: selected ? palette.primary : palette.borderStrong, opacity: pressed ? 0.8 : 1 }]}
    >
      {selected ? <Icon name="check" size={16} color={color} /> : icon ? <Icon name={icon} size={16} color={palette.muted} /> : null}
      <Text style={[styles.label, { color }]}>{label}</Text>
    </Pressable>
  )
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: control.md, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderWidth: 1, borderRadius: radius.pill, flexShrink: 1 },
  label: { ...type.small, fontFamily: family.semibold, flexShrink: 1 },
})
