import { Pressable, StyleSheet, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { control, family, radius, spacing, type, usePalette } from './theme'
import { Text } from './Text'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: IconName
  testID?: string
}

interface SegmentedProps<T extends string> {
  options: readonly SegmentedOption<T>[]
  value: T | null
  onChange: (value: T) => void
  /** `tabs` : un filtre de la liste, un simple trait sous le choix. `fill` : un choix qui engage le geste. */
  variant?: 'fill' | 'tabs'
  testID?: string
}

/**
 * Un choix fermé parmi deux à quatre valeurs, toute la largeur : la position se retient, le pouce n'a pas à viser.
 * Jamais la seule couleur : le choix en cours est aussi dit à l'accessibilité et marqué d'un trait ou d'un aplat.
 */
export function Segmented<T extends string>({ options, value, onChange, variant = 'fill', testID }: SegmentedProps<T>) {
  const palette = usePalette()
  const fill = variant === 'fill'

  return (
    <View style={[fill ? styles.fill : styles.tabs, fill ? { backgroundColor: palette.surfaceAlt } : { borderBottomColor: palette.border }]} testID={testID}>
      {options.map((option) => {
        const selected = option.value === value
        const color = selected ? (fill ? palette.onPrimary : palette.primary) : palette.text

        return (
          <Pressable
            key={option.value}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => onChange(option.value)}
            testID={option.testID}
            style={({ pressed }) => [
              styles.segment,
              fill && styles.fillSegment,
              fill && selected && { backgroundColor: palette.primary },
              !fill && styles.tabSegment,
              !fill && { borderBottomColor: selected ? palette.primary : 'transparent' },
              { opacity: pressed ? 0.7 : 1 },
            ]}
          >
            {option.icon ? <Icon name={option.icon} size={18} color={color} /> : null}
            <Text numberOfLines={2} style={[styles.label, { color, fontFamily: selected ? family.semibold : family.medium }]}>{option.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  fill: { flexDirection: 'row', padding: spacing.xxs, gap: spacing.xxs, borderRadius: radius.md },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  segment: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.xs, minHeight: control.md, paddingHorizontal: spacing.xs },
  fillSegment: { borderRadius: radius.sm },
  tabSegment: { borderBottomWidth: 3 },
  label: { ...type.small, flexShrink: 1, textAlign: 'center' },
})
