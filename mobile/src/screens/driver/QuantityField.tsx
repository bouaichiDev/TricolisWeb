import { StyleSheet, TextInput, View } from 'react-native'

import { fr } from '@/i18n/fr'
import { IconButton, radius, spacing, Text, type, usePalette } from '@/ui'

interface QuantityFieldProps {
  label: string
  value: string
  onChangeText: (text: string) => void
  onStep: (delta: 1 | -1) => void
  /** Le champ ; `-minus`, `-plus` pour les boutons. */
  testID: string
}

/**
 * Comme `QuantityStepper` (moins, plus, 48 pt), le chiffre restant saisissable : une quantité
 * de prestation peut être décimale (`decimal(12,3)`), ce que des boutons d'une unité ne savent pas dire.
 */
export function QuantityField({ label, value, onChangeText, onStep, testID }: QuantityFieldProps) {
  const palette = usePalette()
  const text = fr.driver.ui.execution

  return (
    <View style={styles.root}>
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
      <View style={[styles.stepper, { borderColor: palette.borderStrong, backgroundColor: palette.surface }]}>
        <IconButton icon="minus" accessibilityLabel={text.decrease(label)} onPress={() => onStep(-1)} testID={`${testID}-minus`} />
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          keyboardType="decimal-pad"
          selectTextOnFocus
          style={[styles.input, { color: palette.text }]}
          testID={testID}
        />
        <IconButton icon="plus" accessibilityLabel={text.increase(label)} onPress={() => onStep(1)} testID={`${testID}-plus`} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  label: { ...type.body, flex: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.sm },
  input: { ...type.heading, minWidth: 52, paddingVertical: 0, textAlign: 'center', fontVariant: ['tabular-nums'] },
})
