import { StyleSheet, View } from 'react-native'

import type { RefusalCause } from '@/depot/receptions/refusalReasons'
import { fr } from '@/i18n/fr'
import { Chip, spacing, Text, type, usePalette } from '@/ui'

const t = fr.depotRefusal

interface RefusalFieldsProps {
  /** Motifs codés servis ; vides tant que le métier ne les a pas fournis (seul le motif écrit compte alors). */
  causes: RefusalCause[]
  value: string | null
  onChange: (code: string) => void
}

/** Le motif codé d'un refus, s'il y en a, et ce que le refus implique : le colis n'entre pas au dépôt. */
export function RefusalFields({ causes, value, onChange }: RefusalFieldsProps) {
  const palette = usePalette()

  return (
    <View style={styles.block}>
      {causes.length > 0 ? (
        <>
          <Text style={[styles.label, { color: palette.text }]}>{t.cause}</Text>
          <View style={styles.row}>
            {causes.map((cause) => (
              <Chip key={cause.code} label={cause.label} selected={cause.code === value} onPress={() => onChange(cause.code)} testID={`refusal-${cause.code}`} />
            ))}
          </View>
        </>
      ) : null}
      <Text style={[styles.hint, { color: palette.muted }]} testID="refusal-hint">{t.hint}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  label: { ...type.label },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  hint: { ...type.small },
})
