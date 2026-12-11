import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { control, Icon, radius, spacing, Text, type, usePalette } from '@/ui'

interface ChoiceChipProps {
  label: string
  selected: boolean
  onPress: () => void
  testID?: string
}

/** Un choix : ce qui est retenu se voit à son fond, à son bord et à sa coche. Ce n'est pas l'action de l'écran. */
export function ChoiceChip({ label, selected, onPress, testID }: ChoiceChipProps) {
  const palette = usePalette()

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      testID={testID}
      style={[styles.chip, { backgroundColor: selected ? palette.primary : palette.surface, borderColor: selected ? palette.primary : palette.borderStrong }]}
    >
      {selected ? <Icon name="check" size={16} color={palette.onPrimary} /> : null}
      <Text style={[styles.label, { color: selected ? palette.onPrimary : palette.text }]}>{label}</Text>
    </Pressable>
  )
}

export function ChoiceRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: control.md, paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderWidth: 1, borderRadius: radius.sm, flexShrink: 1 },
  label: { ...type.label, flexShrink: 1 },
})
