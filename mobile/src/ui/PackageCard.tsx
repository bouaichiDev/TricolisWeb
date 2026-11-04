import type { ReactNode } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { Card } from './Card'
import { DetailLines, type DetailLine } from './DetailLines'
import { Icon } from './Icon'
import { StageBadge, type OperationStage } from './StageBadge'
import { StatusBadge, type StatusBadgeProps } from './StatusBadge'
import { spacing, type Tone, type, usePalette } from './theme'

interface PackageCardProps {
  barcode: string
  /** Commande et client, déjà composés. */
  subtitle?: string | null
  status?: Pick<StatusBadgeProps, 'label' | 'tone'> | null
  stage?: OperationStage | null
  stageLabel?: string
  /** Emplacement, poids, alerte : une ligne chacun. */
  details?: readonly DetailLine[]
  /** Conflit ou anomalie : le bord prend ce ton. */
  tone?: Tone
  onPress?: () => void
  /** Les gestes de la carte. */
  children?: ReactNode
  testID?: string
}

/** Un colis dans une liste. Le code se lit d'abord, l'état vient juste à côté. */
export function PackageCard({ barcode, subtitle, status, stage, stageLabel, details = [], tone, onPress, children, testID }: PackageCardProps) {
  const palette = usePalette()

  return (
    <Card onPress={onPress} tone={tone} testID={testID}>
      <View style={styles.head}>
        <Icon name="package" size={18} color={palette.muted} />
        <Text style={[styles.code, { color: palette.text }]}>{barcode}</Text>
        {status ? <StatusBadge {...status} /> : null}
      </View>
      {subtitle ? <Text style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text> : null}
      <DetailLines lines={details} />
      {stage ? <StageBadge stage={stage} label={stageLabel} /> : null}
      {children}
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  code: { ...type.body, fontWeight: '700', flex: 1 },
  subtitle: { ...type.small },
})
