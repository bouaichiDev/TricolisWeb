import type { ReactNode } from 'react'
import { StyleSheet, View } from 'react-native'

import { Icon, type IconName } from './Icon'
import { StageBadge, type OperationStage } from './StageBadge'
import { radius, spacing, toneColors, type, usePalette } from './theme'
import { Text } from './Text'

export type ScanResultTone = 'success' | 'warning' | 'danger' | 'info'

interface ScanResultProps {
  /** `success` pour ce que le serveur a confirmé, jamais pour un scan en attente d'envoi : `info` avec `stage="device"`. */
  tone: ScanResultTone
  title?: string | null
  /** Le code lu : le plus grand texte du bloc, lisible à bout de bras. */
  code?: string | null
  message?: string | null
  stage?: OperationStage | null
  stageLabel?: string
  /** Les gestes sur ce scan (signaler, corriger). */
  children?: ReactNode
  testID?: string
  messageTestID?: string
}

const ICONS: Record<ScanResultTone, IconName> = { success: 'checkCircle', warning: 'alert', danger: 'closeCircle', info: 'info' }

/** Le retour d'un scan dans une série : couleur, icône, code en grand, annoncé tout de suite. Aucun son ni vibration : la permission est bloquée. */
export function ScanResult({ tone, title, code, message, stage, stageLabel, children, testID, messageTestID }: ScanResultProps) {
  const palette = usePalette()
  const { foreground, surface } = toneColors(palette, tone)

  return (
    <View style={[styles.box, { backgroundColor: surface, borderLeftColor: foreground }]} testID={testID}>
      <View accessible accessibilityRole={tone === 'danger' ? 'alert' : 'text'} accessibilityLiveRegion="assertive" style={styles.head}>
        <Icon name={ICONS[tone]} size={26} color={foreground} />
        <View style={styles.texts}>
          {code ? <Text style={[styles.code, { color: palette.text }]}>{code}</Text> : null}
          {title ? <Text style={[styles.title, { color: palette.text }]}>{title}</Text> : null}
          {message ? <Text style={[styles.message, { color: palette.text }]} testID={messageTestID}>{message}</Text> : null}
          {stage ? <StageBadge stage={stage} label={stageLabel} /> : null}
        </View>
      </View>
      {children ? <View style={styles.actions}>{children}</View> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  box: { borderLeftWidth: 5, borderRadius: radius.sm, padding: spacing.sm, gap: spacing.sm },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  texts: { flex: 1, gap: spacing.xxs },
  code: { ...type.display, fontVariant: ['tabular-nums'] },
  title: { ...type.label },
  message: { ...type.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
