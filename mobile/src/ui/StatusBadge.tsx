import { StyleSheet, Text, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { radius, spacing, type Tone, toneColors, type, usePalette } from './theme'

export interface StatusBadgeProps {
  /** Le libellé du référentiel (ou de `fr`) : jamais un code ni un statut écrit ici. */
  label: string
  tone?: Tone
  icon?: IconName
  testID?: string
}

/** Un statut : couleur, et toujours du texte. */
export function StatusBadge({ label, tone = 'neutral', icon, testID }: StatusBadgeProps) {
  const palette = usePalette()
  const { foreground, surface } = toneColors(palette, tone)

  return (
    <View style={[styles.badge, { backgroundColor: surface }]} testID={testID}>
      {icon ? <Icon name={icon} size={13} color={foreground} strokeWidth={2.5} /> : null}
      <Text style={[styles.label, { color: foreground }]}>{label}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xxs, borderRadius: radius.pill, flexShrink: 1 },
  label: { ...type.caption, fontWeight: '600', flexShrink: 1 },
})
