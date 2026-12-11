import { StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'

import { IconButton } from './IconButton'
import { radius, spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface QuantityStepperProps {
  label: string
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  disabled?: boolean
  /** Préfixe : `<testID>-minus`, `<testID>-plus`, `<testID>-value`. */
  testID?: string
}

/** Une quantité, d'une main : 48 pt de chaque côté, jamais hors bornes. */
export function QuantityStepper({ label, value, onChange, min = 0, max, disabled = false, testID }: QuantityStepperProps) {
  const palette = usePalette()
  const atMin = value <= min
  const atMax = max !== undefined && value >= max

  return (
    <View style={styles.root}>
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
      <View style={[styles.stepper, { borderColor: palette.borderStrong, backgroundColor: palette.surface }]}>
        <IconButton icon="minus" accessibilityLabel={fr.ui.stepper.decrease(label)} disabled={disabled || atMin} onPress={() => onChange(value - 1)} testID={testID ? `${testID}-minus` : undefined} />
        <Text accessibilityLabel={`${label} : ${value}`} style={[styles.value, { color: palette.text }]} testID={testID ? `${testID}-value` : undefined}>{value}</Text>
        <IconButton icon="plus" accessibilityLabel={fr.ui.stepper.increase(label)} disabled={disabled || atMax} onPress={() => onChange(value + 1)} testID={testID ? `${testID}-plus` : undefined} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  label: { ...type.body, flex: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.sm },
  value: { ...type.heading, minWidth: 40, textAlign: 'center', fontVariant: ['tabular-nums'] },
})
