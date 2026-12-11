import { Pressable, StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'

import { Icon, type IconName } from './Icon'
import { spacing, type Tone, toneColors, touchTarget, type, usePalette } from './theme'
import { Text } from './Text'

interface SyncStatusProps {
  running: boolean
  /** Enregistré sur l'appareil, pas encore envoyé. */
  pending: number
  /** Conflits, refus et fichiers bloqués. */
  toHandle: number
  /** Déjà composé par l'appelant : « Dernière synchronisation : … » ou « Jamais synchronisé ». */
  lastSync: string
  error?: string | null
  onPress?: () => void
  testID?: string
}

function headline({ running, pending, toHandle, lastSync }: SyncStatusProps): { icon: IconName; tone: Tone; text: string } {
  if (toHandle > 0) return { icon: 'alert', tone: 'danger', text: fr.ui.sync.toHandle(toHandle) }
  if (running) return { icon: 'refresh', tone: 'info', text: fr.sync.running }
  if (pending > 0) return { icon: 'smartphone', tone: 'warning', text: fr.ui.sync.pending(pending) }
  return { icon: 'refresh', tone: 'neutral', text: lastSync }
}

/**
 * L'état de synchronisation en une ligne. Rien à envoyer ne se dit pas « tout est confirmé » :
 * sans attente, on donne seulement la date du dernier passage.
 */
export function SyncStatus(props: SyncStatusProps) {
  const palette = usePalette()
  const { icon, tone, text } = headline(props)
  const color = toneColors(palette, tone).foreground
  const detail = props.error ?? (text === props.lastSync ? null : props.lastSync)
  const body = (
    <>
      <Icon name={icon} size={20} color={color} />
      <View style={styles.texts}>
        <Text style={[styles.title, { color: tone === 'neutral' ? palette.text : color }]}>{text}</Text>
        {detail ? <Text style={[styles.detail, { color: palette.muted }]}>{detail}</Text> : null}
      </View>
      {props.onPress ? <Icon name="chevronRight" size={18} color={palette.muted} /> : null}
    </>
  )

  if (!props.onPress) return <View style={styles.row} testID={props.testID}>{body}</View>
  return <Pressable accessibilityRole="button" onPress={props.onPress} style={styles.row} testID={props.testID}>{body}</Pressable>
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: touchTarget + spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  texts: { flex: 1, gap: spacing.xxs },
  title: { ...type.label },
  detail: { ...type.small },
})
