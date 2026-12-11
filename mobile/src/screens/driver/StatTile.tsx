import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Icon, type IconName, spacing, Text, type Tone, toneColors, type, usePalette } from '@/ui'

interface StatTileProps {
  label: string
  value: number | string
  icon?: IconName
  /** `neutral` : le chiffre garde la couleur du texte. */
  tone?: Tone
  testID?: string
}

/** Un chiffre et ce qu'il compte : se lit d'un coup d'œil, le libellé reste du texte. */
export function StatTile({ label, value, icon, tone = 'neutral', testID }: StatTileProps) {
  const palette = usePalette()
  const color = tone === 'neutral' ? palette.text : toneColors(palette, tone).foreground

  return (
    <View accessible accessibilityLabel={`${label} : ${value}`} style={styles.tile} testID={testID}>
      <View style={styles.top}>
        {icon ? <Icon name={icon} size={14} color={color} /> : null}
        <Text style={[styles.value, { color }]}>{value}</Text>
      </View>
      <Text style={[styles.label, { color: palette.muted }]}>{label}</Text>
    </View>
  )
}

/** Une rangée de chiffres qui passe à la ligne plutôt que de couper un libellé en grande police. */
export function StatRow({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: { flexGrow: 1, flexBasis: '22%', minWidth: 64 },
  top: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  value: { ...type.title, fontVariant: ['tabular-nums'] },
  label: { ...type.caption },
})
