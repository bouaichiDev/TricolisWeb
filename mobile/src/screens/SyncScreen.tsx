import { router } from 'expo-router'
import { useEffect } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import type { OutboxStatus } from '@/offline/outbox'
import { useSync } from '@/runtime/AppProvider'
import { Banner, Button, Card, Icon, type IconName, ListRow, radius, Screen, Section, spacing, type Tone, toneColors, type, usePalette } from '@/ui'

import { DiagnosticsBlock } from './DiagnosticsBlock'
import { VaultKeyNotice } from './VaultKeyNotice'

const SHOWN = ['pending', 'conflict', 'rejected', 'accepted'] as const satisfies readonly OutboxStatus[]

/** L'état d'une opération du journal. « Envoyée » reste en bleu : reçue par le serveur, ce n'est pas encore confirmé au dépôt. */
const STATES: Record<OutboxStatus, { icon: IconName; tone: Tone }> = {
  pending: { icon: 'smartphone', tone: 'warning' },
  accepted: { icon: 'server', tone: 'info' },
  rejected: { icon: 'closeCircle', tone: 'danger' },
  conflict: { icon: 'alert', tone: 'danger' },
  resolved: { icon: 'check', tone: 'neutral' },
}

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
      onBack={() => router.back()}
      footer={<Button label={fr.sync.syncNow} icon="refresh" busy={snapshot.running} onPress={() => { void runner.sync() }} testID="sync-now" />}
    >
      {error !== null && error !== 'auth' && error !== 'revoked' ? <Banner tone="warning" message={fr.sync.errors[error]} testID="sync-error" /> : null}
      {snapshot.retryInMs !== null ? <Text style={[styles.note, { color: palette.muted }]}>{fr.sync.retryIn(Math.round(snapshot.retryInMs / 1000))}</Text> : null}

      <View style={styles.counts}>
        {SHOWN.map((key) => (
          <View key={key} style={[styles.count, { backgroundColor: palette.surface, borderColor: palette.border }]} testID={`count-${key}`}>
            <Text style={[styles.value, { color: palette.text }]}>{snapshot.counts[key]}</Text>
            <Text style={[styles.note, { color: palette.muted }]}>{fr.sync.counts[key]}</Text>
          </View>
        ))}
      </View>
      {snapshot.counts.conflict > 0 ? <Banner tone="warning" message={fr.sync.conflictsHint} /> : null}
      <Card flush>
        <ListRow icon="alert" iconTone={toHandle > 0 ? 'danger' : 'neutral'} title={fr.issues.open(toHandle)} onPress={() => router.push('/issues')} testID="open-issues" />
      </Card>
      <VaultKeyNotice />
      <DiagnosticsBlock />

      <Section title={fr.sync.journal} count={snapshot.journal.length}>
        {snapshot.journal.length === 0 ? <Text style={[styles.note, { color: palette.muted }]}>{fr.sync.emptyJournal}</Text> : null}
        {snapshot.journal.map((entry) => {
          const { icon, tone } = STATES[entry.status]
          return (
            <View key={entry.operationId} style={[styles.entry, { borderColor: palette.border }]}>
              <View style={styles.line}>
                <Icon name={icon} size={16} color={toneColors(palette, tone).foreground} />
                <Text style={[styles.entryTitle, { color: palette.text }]}>{`${fr.sync.types[entry.type] ?? entry.type} · ${fr.sync.statuses[entry.status]}`}</Text>
              </View>
              <Text style={[styles.note, { color: palette.muted }]}>{formatDateTime(entry.occurredAt)}</Text>
              {entry.message ? <Text style={[styles.note, { color: palette.muted }]}>{entry.message}</Text> : null}
              {entry.status === 'conflict'
                ? <Button label={fr.sync.keepServer} variant="secondary" inline onPress={() => { void runner.keepServerValue(entry.operationId) }} testID={`keep-${entry.operationId}`} />
                : null}
            </View>
          )
        })}
      </Section>
    </Screen>
  )
}

const styles = StyleSheet.create({
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  count: { flexGrow: 1, flexBasis: '22%', minWidth: 72, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  value: { ...type.title },
  note: { ...type.small },
  entry: { borderBottomWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm, gap: spacing.xxs },
  line: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  entryTitle: { ...type.small, fontWeight: '600', flexShrink: 1 },
})
