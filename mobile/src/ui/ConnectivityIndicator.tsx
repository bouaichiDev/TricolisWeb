import { Pressable, StyleSheet } from 'react-native'

import type { ConnectivityView, NetworkKind } from '@/connectivity/connectivity'
import { fr } from '@/i18n/fr'

import { Icon, type IconName } from './Icon'
import { control, family, radius, spacing, type, usePalette } from './theme'
import { Text } from './Text'

const NETWORK_ICONS: Record<NetworkKind, IconName> = {
  wifi: 'wifi',
  '5g': 'signal',
  '4g': 'signal',
  '3g': 'signal',
  '2g': 'signal',
  mobile: 'signal',
  ethernet: 'ethernet',
  offline: 'wifiOff',
  unknown: 'help',
}

/** Ce qui demande un regard, après le réseau : une icône, ou le nombre d'opérations qui attendent. Rien quand tout va bien. */
function attention({ network, server, sync, pending }: ConnectivityView): { icon: IconName } | { count: number } | null {
  if (sync === 'conflict' || sync === 'error' || server === 'failing') return { icon: 'alert' }
  if (network !== 'offline' && server === 'unreachable') return { icon: 'serverOff' }
  if (sync === 'syncing') return { icon: 'refresh' }
  return pending > 0 ? { count: pending } : null
}

interface ConnectivityIndicatorProps {
  view: ConnectivityView
  onPress: () => void
  testID?: string
}

/**
 * Le réseau, l'accès au serveur et la synchronisation en un coup d'œil, posé sur la plaque des en-têtes. Le libellé dit le réseau ; une icône
 * de plus dit ce qui ne va pas, car Wi-Fi ne veut pas dire serveur joignable. Reçoit l'état, ne l'observe pas : voir `ConnectivityStatus`.
 */
export function ConnectivityIndicator({ view, onPress, testID = 'connectivity-indicator' }: ConnectivityIndicatorProps) {
  const palette = usePalette()
  const t = fr.connectivity
  const extra = attention(view)
  const warned = extra !== null || view.network === 'offline'
  const color = warned ? palette.plateWarning : palette.onAnthracite

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t.describe(t.network[view.network], t.server[view.server], t.sync[view.sync], view.pending)}
      hitSlop={control.hitSlopSm}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [styles.pill, { borderColor: warned ? palette.plateWarning : palette.plateRest, opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon name={NETWORK_ICONS[view.network]} size={14} color={color} />
      <Text numberOfLines={1} style={[styles.label, { color }]}>{t.compact[view.network]}</Text>
      {extra !== null && 'icon' in extra ? <Icon name={extra.icon} size={14} color={palette.plateWarning} /> : null}
      {extra !== null && 'count' in extra ? <Text style={[styles.count, { color: palette.plateWarning }]} testID={`${testID}-pending`}>{extra.count}</Text> : null}
    </Pressable>
  )
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 28, paddingHorizontal: spacing.sm, borderWidth: 1, borderRadius: radius.pill },
  label: { ...type.caption, fontFamily: family.medium },
  count: { ...type.caption, fontFamily: family.semibold, fontVariant: ['tabular-nums'] },
})
