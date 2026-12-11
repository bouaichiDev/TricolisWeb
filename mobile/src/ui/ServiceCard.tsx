import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Card } from './Card'
import { DetailLines, type DetailLine } from './DetailLines'
import { Icon, type IconName } from './Icon'
import { StageBadge, type OperationStage } from './StageBadge'
import { StatusBadge, type StatusBadgeProps } from './StatusBadge'
import { family, spacing, type Tone, type, usePalette } from './theme'
import { Text } from './Text'

interface ServiceCardProps {
  name: string
  icon?: IconName
  status?: Pick<StatusBadgeProps, 'label' | 'tone'> | null
  instructions?: string | null
  /** Début, fin, durée, déjà formatés. */
  details?: readonly DetailLine[]
  stage?: OperationStage | null
  stageLabel?: string
  tone?: Tone
  /** Démarrer, terminer, issue : la logique reste à l'écran (`screens/driver/ServiceCard`). */
  children?: ReactNode
  testID?: string
}

/** Une prestation : présentation seule, sans règle de transition. */
export function ServiceCard({ name, icon = 'clipboard', status, instructions, details = [], stage, stageLabel, tone, children, testID }: ServiceCardProps) {
  const palette = usePalette()

  return (
    <Card tone={tone} testID={testID}>
      <View style={styles.head}>
        <Icon name={icon} size={18} color={palette.primary} />
        <Text style={[styles.name, { color: palette.text }]}>{name}</Text>
        {status ? <StatusBadge {...status} /> : null}
      </View>
      {instructions ? <Text style={[styles.instructions, { color: palette.muted }]}>{instructions}</Text> : null}
      <DetailLines lines={details} />
      {stage ? <StageBadge stage={stage} label={stageLabel} /> : null}
      {children}
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  name: { ...type.body, fontFamily: family.condensedSemibold, flex: 1 },
  instructions: { ...type.small },
})
