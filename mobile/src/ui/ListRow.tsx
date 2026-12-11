import type { ReactNode } from 'react'
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { family, spacing, type Tone, toneColors, touchTarget, type, usePalette } from './theme'
import { Text } from './Text'

interface ListRowProps {
  title: string
  subtitle?: string | null
  /** Une ligne de plus sous le sous-titre (heure, code). */
  meta?: string | null
  icon?: IconName
  iconTone?: Tone
  /** À droite : badge, compteur. */
  trailing?: ReactNode
  onPress?: () => void
  busy?: boolean
  disabled?: boolean
  accessibilityLabel?: string
  testID?: string
}

/** Une ligne dense : icône, texte, état, chevron quand elle mène quelque part. */
export function ListRow({ title, subtitle, meta, icon, iconTone, trailing, onPress, busy = false, disabled = false, accessibilityLabel, testID }: ListRowProps) {
  const palette = usePalette()
  const inactive = disabled || busy
  const iconColor = iconTone ? toneColors(palette, iconTone).foreground : palette.muted
  const body = (
    <>
      {icon ? <Icon name={icon} size={20} color={iconColor} /> : null}
      <View style={styles.texts}>
        <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
        {subtitle ? <Text style={[styles.detail, { color: palette.muted }]}>{subtitle}</Text> : null}
        {meta ? <Text style={[styles.detail, { color: palette.muted }]}>{meta}</Text> : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {busy ? <ActivityIndicator color={palette.primary} /> : null}
      {onPress && !busy ? <Icon name="chevronRight" size={18} color={palette.muted} /> : null}
    </>
  )

  if (!onPress) return <View style={styles.row} testID={testID}>{body}</View>
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy }}
      disabled={inactive}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? palette.surfaceAlt : 'transparent', opacity: inactive && !busy ? 0.55 : 1 }]}
    >
      {body}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget + spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  texts: { flex: 1, gap: spacing.xxs },
  trailing: { justifyContent: 'center' },
  title: { ...type.body, fontFamily: family.medium },
  detail: { ...type.small },
})
