import type { ReactNode } from 'react'
import { Pressable, StyleSheet, View } from 'react-native'

import { DetailLines, type DetailLine } from './DetailLines'
import { StageBadge, type OperationStage } from './StageBadge'
import { StatusBadge, type StatusBadgeProps } from './StatusBadge'
import { spacing, type Tone, toneColors, type, usePalette } from './theme'
import { Text } from './Text'

interface PackageCardProps {
  barcode: string
  /** Commande et client, déjà composés. */
  subtitle?: string | null
  status?: Pick<StatusBadgeProps, 'label' | 'tone'> | null
  stage?: OperationStage | null
  stageLabel?: string
  /** Emplacement, poids, alerte : une ligne chacun. */
  details?: readonly DetailLine[]
  /** Conflit ou anomalie : un filet de ce ton sur le bord. */
  tone?: Tone
  onPress?: () => void
  /** Les gestes de la ligne. */
  children?: ReactNode
  testID?: string
}

/**
 * Un colis : une ligne de manifeste, pas une carte. Le code se lit d'abord, en grand, à bout de bras ;
 * l'état juste à côté. Les lignes s'enchaînent sur une même surface, séparées par un filet.
 */
export function PackageCard({ barcode, subtitle, status, stage, stageLabel, details = [], tone, onPress, children, testID }: PackageCardProps) {
  const palette = usePalette()
  const rowStyle = [styles.row, { backgroundColor: palette.surface, borderBottomColor: palette.border }]
  const body = (
    <>
      {tone && tone !== 'neutral' ? <View style={[styles.flag, { backgroundColor: toneColors(palette, tone).foreground }]} /> : null}
      <View style={styles.head}>
        <Text style={[styles.code, { color: palette.text }]}>{barcode}</Text>
        {status ? <StatusBadge {...status} /> : null}
      </View>
      {subtitle ? <Text style={[type.small, { color: palette.muted }]}>{subtitle}</Text> : null}
      <DetailLines lines={details} />
      {stage ? <StageBadge stage={stage} label={stageLabel} /> : null}
      {children}
    </>
  )

  if (!onPress) return <View style={rowStyle} testID={testID}>{body}</View>
  return (
    <Pressable accessibilityRole="button" onPress={onPress} testID={testID} style={({ pressed }) => [...rowStyle, pressed && { backgroundColor: palette.surfaceAlt }]}>
      {body}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: spacing.page, paddingVertical: spacing.md, gap: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth },
  flag: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  code: { ...type.code, flex: 1 },
})
