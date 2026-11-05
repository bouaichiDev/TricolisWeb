import { StyleSheet, View } from 'react-native'

import type { ConnectivityView } from '@/connectivity/connectivity'
import { formatDateTime, formatTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'

import { Banner } from './Banner'
import { ConfirmBottomSheet } from './ConfirmBottomSheet'
import { ListRow } from './ListRow'
import { family, spacing, type, usePalette } from './theme'
import { Text } from './Text'

const t = fr.connectivity.panel

function Row({ label, value, note, testID }: { label: string; value: string; note?: string | null; testID: string }) {
  const palette = usePalette()

  return (
    <View style={[styles.row, { borderBottomColor: palette.border }]} testID={testID}>
      <Text style={[styles.label, { color: palette.muted }]}>{label}</Text>
      <View style={styles.values}>
        <Text style={[styles.value, { color: palette.text }]}>{value}</Text>
        {note ? <Text style={[styles.note, { color: palette.muted }]}>{note}</Text> : null}
      </View>
    </View>
  )
}

function serverNote({ server, lastAttemptAt }: ConnectivityView): string | null {
  if (lastAttemptAt === null || server === 'noNetwork' || server === 'checking') return null
  return server === 'reachable' ? t.checkedAt(formatTime(lastAttemptAt)) : t.triedAt(formatTime(lastAttemptAt))
}

function advice({ network, server }: ConnectivityView): string | null {
  if (network === 'offline') return t.offline
  if (server === 'unreachable') return t.noServer
  return server === 'failing' ? t.failing : null
}

interface ConnectivityPanelProps {
  visible: boolean
  view: ConnectivityView
  onSync: () => void
  onDetails: () => void
  onClose: () => void
}

/** Le détail derrière l'indicateur : les trois informations séparées, et l'envoi à la demande. Il se ferme même pendant une synchronisation. */
export function ConnectivityPanel({ visible, view, onSync, onDetails, onClose }: ConnectivityPanelProps) {
  const labels = fr.connectivity
  const help = advice(view)

  return (
    <ConfirmBottomSheet
      visible={visible}
      title={t.title}
      confirmLabel={t.syncNow}
      cancelLabel={t.close}
      onConfirm={onSync}
      onCancel={onClose}
      testID="connectivity-panel"
    >
      <View>
        <Row label={t.network} value={labels.network[view.network]} testID="connectivity-network" />
        <Row label={t.server} value={labels.server[view.server]} note={serverNote(view)} testID="connectivity-server" />
        <Row label={t.sync} value={labels.sync[view.sync]} testID="connectivity-sync" />
        <Row label={t.pending} value={String(view.pending)} testID="connectivity-pending" />
        {view.toHandle > 0 ? <Row label={t.toHandle} value={String(view.toHandle)} testID="connectivity-to-handle" /> : null}
        <Row label={t.lastSync} value={view.lastSyncAt === null ? t.never : formatDateTime(view.lastSyncAt)} testID="connectivity-last-sync" />
      </View>
      {help ? <Banner tone="warning" message={help} testID="connectivity-advice" /> : null}
      <ListRow icon="refresh" title={t.details} onPress={onDetails} testID="connectivity-details" />
    </ConfirmBottomSheet>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  label: { ...type.small, flexShrink: 1 },
  values: { alignItems: 'flex-end', flexShrink: 1 },
  value: { ...type.small, fontFamily: family.semibold, textAlign: 'right' },
  note: { ...type.caption, textAlign: 'right' },
})
