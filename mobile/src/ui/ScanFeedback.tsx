import { StyleSheet, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { radius, spacing, toneColors, type, usePalette } from './theme'
import { Text } from './Text'

type ScanTone = 'success' | 'warning' | 'danger' | 'info'

interface ScanFeedbackProps {
  /** `success` seulement pour ce qui est vraiment acquis : un scan en attente d'envoi est `info` ou `warning`. */
  tone: ScanTone
  title: string
  detail?: string | null
  code?: string | null
  testID?: string
}

const ICONS: Record<ScanTone, IconName> = { success: 'checkCircle', warning: 'alert', danger: 'closeCircle', info: 'info' }

/** Le retour d'un scan, lisible à bout de bras et annoncé tout de suite. Aucun son, aucune vibration : la permission est bloquée. */
export function ScanFeedback({ tone, title, detail, code, testID }: ScanFeedbackProps) {
  const palette = usePalette()
  const { foreground, surface } = toneColors(palette, tone)

  return (
    <View
      accessibilityRole={tone === 'danger' ? 'alert' : 'text'}
      accessible
      accessibilityLiveRegion="assertive"
      style={[styles.box, { backgroundColor: surface, borderLeftColor: foreground }]}
      testID={testID}
    >
      <Icon name={ICONS[tone]} size={28} color={foreground} />
      <View style={styles.texts}>
        <Text style={[styles.title, { color: palette.text }]}>{title}</Text>
        {code ? <Text style={[styles.code, { color: palette.text }]}>{code}</Text> : null}
        {detail ? <Text style={[styles.detail, { color: palette.text }]}>{detail}</Text> : null}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderLeftWidth: 5, borderRadius: radius.sm },
  texts: { flex: 1, gap: spacing.xxs },
  title: { ...type.heading },
  code: { ...type.label, fontVariant: ['tabular-nums'] },
  detail: { ...type.small },
})
