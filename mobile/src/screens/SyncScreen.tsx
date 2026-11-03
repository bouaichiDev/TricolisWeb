import { router } from 'expo-router'
import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import type { OutboxStatus } from '@/offline/outbox'
import { useSync } from '@/runtime/AppProvider'
import { Banner, Button, font, radius, Screen, spacing, usePalette } from '@/ui'

import { DiagnosticsBlock } from './DiagnosticsBlock'
import { VaultKeyNotice } from './VaultKeyNotice'

const SHOWN = ['pending', 'conflict', 'rejected', 'accepted'] as const satisfies readonly OutboxStatus[]

/** L'état de la synchronisation : compteurs, erreurs, journal, bouton. */
export function SyncScreen() {
  const { snapshot, runner } = useSync()
  const palette = usePalette()

  useEffect(() => { void runner.refresh() }, [runner])

  const error = snapshot.lastReport?.error ?? null
  const toHandle = snapshot.counts.conflict + snapshot.counts.rejected + snapshot.stuck
  const status = snapshot.running
    ? fr.sync.running
    : snapshot.lastSyncAt === null ? fr.sync.never : fr.sync.lastSync(formatDateTime(snapshot.lastSyncAt))

  return (
    <Screen
      title={fr.sync.title}
      subtitle={status}
      footer={<Button label={fr.sync.syncNow} busy={snapshot.running} onPress={() => { void runner.sync() }} testID="sync-now" />}
    >
      {error !== null && error !== 'auth' && error !== 'revoked' ? <Banner tone="warning" message={fr.sync.errors[error]} testID="sync-error" /> : null}
      {snapshot.retryInMs !== null ? <Text style={{ color: palette.muted }}>{fr.sync.retryIn(Math.round(snapshot.retryInMs / 1000))}</Text> : null}

      <View style={styles.counts}>
        {SHOWN.map((key) => (
          <View key={key} style={[styles.count, { backgroundColor: palette.surface, borderColor: palette.border }]} testID={`count-${key}`}>
            <Text style={[styles.value, { color: palette.text }]}>{snapshot.counts[key]}</Text>
            <Text style={{ color: palette.muted }}>{fr.sync.counts[key]}</Text>
          </View>
        ))}
      </View>
      {snapshot.counts.conflict > 0 ? <Banner tone="warning" message={fr.sync.conflictsHint} /> : null}
      <Button label={fr.issues.open(toHandle)} variant={toHandle > 0 ? 'primary' : 'secondary'} onPress={() => router.push('/issues')} testID="open-issues" />
      <VaultKeyNotice />
      <DiagnosticsBlock />

      <Text style={[styles.heading, { color: palette.text }]}>{fr.sync.journal}</Text>
      {snapshot.journal.length === 0 ? <Text style={{ color: palette.muted }}>{fr.sync.emptyJournal}</Text> : null}
      {snapshot.journal.map((entry) => (
        <View key={entry.operationId} style={[styles.entry, { borderColor: palette.border }]}>
          <Text style={{ color: palette.text }}>{`${fr.sync.types[entry.type] ?? entry.type} · ${fr.sync.statuses[entry.status]}`}</Text>
          <Text style={{ color: palette.muted }}>{formatDateTime(entry.occurredAt)}</Text>
          {entry.message ? <Text style={{ color: palette.muted }}>{entry.message}</Text> : null}
          {entry.status === 'conflict'
            ? <Button label={fr.sync.keepServer} variant="secondary" onPress={() => { void runner.keepServerValue(entry.operationId) }} testID={`keep-${entry.operationId}`} />
            : null}
        </View>
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create({
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  count: { flexGrow: 1, flexBasis: '45%', borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: spacing.md },
  value: { fontSize: font.title, fontWeight: '700' },
  heading: { fontSize: font.heading, fontWeight: '600' },
  entry: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm, gap: 2 },
})
