import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Card } from './Card'
import { DetailLines, type DetailLine } from './DetailLines'
import { Icon } from './Icon'
import { RouteBar } from './RouteBar'
import { StageBadge, type OperationStage } from './StageBadge'
import { StatusBadge, type StatusBadgeProps } from './StatusBadge'
import { spacing, type Tone, type, usePalette } from './theme'
import { Text } from './Text'

interface TourCardProps {
  /** Le numéro de la tournée. */
  title: string
  /** La date, déjà formatée. */
  subtitle?: string | null
  status?: Pick<StatusBadgeProps, 'label' | 'tone'> | null
  /** Où en est la dernière opération locale. */
  stage?: OperationStage | null
  stageLabel?: string
  progress?: { value: number; total: number; label?: string } | null
  details?: readonly DetailLine[]
  tone?: Tone
  onPress?: () => void
  children?: ReactNode
  testID?: string
}

/** Une tournée dans une liste ou un tableau de bord. Tout vient des props : ce qui manque ne s'affiche pas. */
export function TourCard({ title, subtitle, status, stage, stageLabel, progress, details = [], tone, onPress, children, testID }: TourCardProps) {
  const palette = usePalette()

  return (
    <Card onPress={onPress} tone={tone} testID={testID}>
      <View style={styles.head}>
        <View style={styles.titles}>
          <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
          {subtitle ? <Text style={[styles.subtitle, { color: palette.muted }]}>{subtitle}</Text> : null}
        </View>
        {status ? <StatusBadge {...status} /> : null}
        {onPress ? <Icon name="chevronRight" size={18} color={palette.muted} /> : null}
      </View>
      {progress ? (
        <View style={styles.route}>
          <View style={styles.routeHead}>
            {progress.label ? <Text style={[type.small, { color: palette.muted }]}>{progress.label}</Text> : null}
            <Text style={[type.label, styles.routeValue, { color: palette.text }]}>{`${progress.value} / ${progress.total}`}</Text>
          </View>
          <RouteBar done={progress.value} total={progress.total} accessibilityLabel={`${progress.label ?? ''} ${progress.value} / ${progress.total}`} />
        </View>
      ) : null}
      <DetailLines lines={details} />
      {stage ? <StageBadge stage={stage} label={stageLabel} /> : null}
      {children}
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  titles: { flex: 1 },
  title: { ...type.title },
  route: { gap: spacing.xs },
  routeHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  routeValue: { marginLeft: 'auto', fontVariant: ['tabular-nums'] },
  subtitle: { ...type.small },
})
