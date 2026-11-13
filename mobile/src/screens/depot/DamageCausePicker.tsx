import { StyleSheet, View } from 'react-native'

import type { DamageCause } from '@/depot/receptions/damage'
import { fr } from '@/i18n/fr'
import { Banner, Chip, spacing, Text, type, usePalette } from '@/ui'

const t = fr.depotReception.damage

interface DamageCausePickerProps {
  /** Causes servies par l'API (`settings.receptions.damageCauses`). */
  causes: DamageCause[]
  value: string | null
  onChange: (code: string) => void
}

/**
 * Le choix de la cause d'un dommage, obligatoire pour un colis endommagé, et l'annonce de
 * sa suite : le serveur ouvre une anomalie « endommagé » pour le responsable.
 */
export function DamageCausePicker({ causes, value, onChange }: DamageCausePickerProps) {
  const palette = usePalette()

  if (causes.length === 0) return <Banner tone="warning" message={t.causesMissing} testID="cause-missing" />

  return (
    <View style={styles.block}>
      <Text style={[styles.label, { color: palette.text }]}>{t.cause}</Text>
      <View style={styles.row}>
        {causes.map((cause) => (
          <Chip key={cause.code} label={cause.label} selected={cause.code === value} onPress={() => onChange(cause.code)} testID={`cause-${cause.code}`} />
        ))}
      </View>
      <Text style={[styles.hint, { color: palette.muted }]} testID="cause-anomaly-hint">{t.anomalyHint}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  label: { ...type.label },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  hint: { ...type.small },
})
