import { StyleSheet, Text, View } from 'react-native'

import { font, radius, spacing, usePalette } from './theme'

interface BannerProps {
  tone: 'info' | 'warning' | 'danger' | 'success'
  message: string
  testID?: string
}

/** Un message d'état : jamais seulement une couleur, toujours du texte. */
export function Banner({ tone, message, testID }: BannerProps) {
  const palette = usePalette()
  const colors = {
    info: { background: palette.surface, text: palette.text },
    warning: { background: palette.warningSurface, text: palette.warning },
    danger: { background: palette.dangerSurface, text: palette.danger },
    success: { background: palette.successSurface, text: palette.success },
  }[tone]

  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : 'text'}
      accessibilityLiveRegion="polite"
      testID={testID}
      style={[styles.banner, { backgroundColor: colors.background, borderColor: palette.border }]}
    >
      <Text style={[styles.text, { color: colors.text }]}>{message}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  banner: { borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, padding: spacing.md },
  text: { fontSize: font.body },
})
