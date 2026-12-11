import { StyleSheet, View } from 'react-native'

import { Card } from './Card'
import { Icon, type IconName } from './Icon'
import { spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface StatTileProps {
  label: string
  icon: IconName
  /** Absent : pas lu, ou pas encore : aucun nombre plutôt qu'un zéro inventé. */
  value?: number | null
  /** Une précision sous le libellé (« 12 colis à constater »). */
  detail?: string | null
  onPress: () => void
  testID?: string
}

/** Un compteur du tableau de bord, qui mène à sa liste. Deux par rangée, en partageant la largeur. */
export function StatTile({ label, icon, value, detail, onPress, testID }: StatTileProps) {
  const palette = usePalette()
  const hasValue = value !== undefined && value !== null

  return (
    <Card onPress={onPress} style={styles.tile} testID={testID}>
      <View style={styles.head}>
        <Icon name={icon} size={20} color={palette.primary} />
        {hasValue ? <Text style={[styles.value, { color: palette.text }]}>{value}</Text> : null}
      </View>
      <Text style={[styles.label, { color: palette.text }]}>{label}</Text>
      {detail ? <Text style={[styles.detail, { color: palette.muted }]}>{detail}</Text> : null}
    </Card>
  )
}

const styles = StyleSheet.create({
  tile: { flexGrow: 1, flexBasis: '45%', minWidth: 132, gap: spacing.xxs },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, minHeight: 30 },
  value: { ...type.display, fontVariant: ['tabular-nums'] },
  label: { ...type.label },
  detail: { ...type.small },
})
