import { StyleSheet, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { radius, spacing, toneColors, type, usePalette } from './theme'
import { Text } from './Text'

type BannerTone = 'info' | 'warning' | 'danger' | 'success'

interface BannerProps {
  tone: BannerTone
  message: string
  testID?: string
}

const ICONS: Record<BannerTone, IconName> = { info: 'info', warning: 'alert', danger: 'alertCircle', success: 'checkCircle' }

/** Un message d'état : jamais seulement une couleur, toujours du texte et une icône. */
export function Banner({ tone, message, testID }: BannerProps) {
  const palette = usePalette()
  const { foreground, surface } = toneColors(palette, tone)

  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      testID={testID}
      style={[styles.banner, { backgroundColor: surface, borderColor: foreground }]}
    >
      <Icon name={ICONS[tone]} size={18} color={foreground} />
      <Text style={[styles.text, { color: palette.text }]}>{message}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', gap: spacing.sm, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  text: { ...type.small, flex: 1 },
})
