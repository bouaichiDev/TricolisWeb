import { StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'

import { Icon } from './Icon'
import { spacing, type, usePalette } from './theme'
import { Text } from './Text'

interface OfflineBannerProps {
  offline: boolean
  /** Opérations gardées sur l'appareil, s'il y en a. */
  pending?: number
  /** La hauteur à laisser libre en bas, sous le texte. */
  clearance?: number
  testID?: string
}

/** Pas de réseau : rien n'est perdu, tout attend sur l'appareil. Reçoit l'état, ne l'observe pas (`useOffline`). */
export function OfflineBanner({ offline, pending = 0, clearance = 0, testID = 'offline-banner' }: OfflineBannerProps) {
  const palette = usePalette()

  if (!offline) return null
  return (
    <View accessibilityRole="text" accessibilityLiveRegion="polite" style={[styles.band, { backgroundColor: palette.warningSurface, paddingBottom: spacing.xs + clearance }]} testID={testID}>
      <Icon name="wifiOff" size={16} color={palette.warning} />
      <Text style={[styles.text, { color: palette.text }]}>{pending > 0 ? fr.ui.offline.pending(pending) : fr.ui.offline.message}</Text>
    </View>
  )
}

const styles = StyleSheet.create({
  band: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingVertical: spacing.xs },
  text: { ...type.caption, flex: 1 },
})
