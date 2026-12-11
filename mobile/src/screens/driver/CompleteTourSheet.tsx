import { useState } from 'react'
import { StyleSheet } from 'react-native'

import type { ClosureTarget } from '@/driver/completion/closure'
import type { CompletionView } from '@/driver/completion/types'
import type { StopView } from '@/driver/delivery/types'
import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useSync } from '@/runtime/AppProvider'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, Card, FormSheet, Section, SyncStatus, Text, TextField, type, usePalette } from '@/ui'

import { CompletionSummaryList } from './CompletionSummaryList'

interface CompleteTourSheetProps {
  visible: boolean
  view: CompletionView
  stops: readonly StopView[]
  label: (code: string) => string
  onConfirm: (reason: string | null) => Promise<void>
  onCancel: () => void
  onOpenStop: (id: string) => void
  onGoTo: (target: ClosureTarget | 'sync' | 'issues') => void
}

/**
 * La synthèse avant de terminer la tournée : un point bloquant empêche de confirmer et dit
 * pourquoi ; une anomalie demande un motif si les règles l'exigent, et mène à l'écran qui la règle.
 * Confirmer écrit la clôture sur l'appareil, le serveur reste seul à la valider.
 */
export function CompleteTourSheet({ visible, view, stops, label, onConfirm, onCancel, onOpenStop, onGoTo }: CompleteTourSheetProps) {
  const palette = usePalette()
  const { snapshot } = useSync()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { summary, state } = view
  const refused = state.kind === 'refused' ? state.message : null
  const blocked = summary === null || summary.blocking.length > 0
  const asksReason = !blocked && (summary.requiresReason || Object.keys(summary.anomalies).length > 0 || refused !== null)
  const toHandle = snapshot.counts.conflict + snapshot.counts.rejected + snapshot.stuck

  async function confirm() {
    setBusy(true)
    try {
      await onConfirm(reason.trim() === '' ? null : reason.trim())
      setReason('')
      setError(null)
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet visible={visible} title={fr.completion.title(view.number ?? '')} onClose={onCancel}>
      {refused !== null ? <Banner tone="danger" message={fr.completion.refused(refused)} testID="complete-refused" /> : null}
      {summary !== null
        ? <CompletionSummaryList summary={summary} stops={stops} label={label} onOpenStop={onOpenStop} onGoTo={onGoTo} />
        : <Banner tone="warning" message={fr.driver.notFound} />}
      <Section title={fr.driver.ui.closure.sync}>
        <Card flush>
          <SyncStatus
            running={snapshot.running}
            pending={snapshot.counts.pending}
            toHandle={toHandle}
            lastSync={snapshot.lastSyncAt === null ? fr.sync.never : fr.sync.lastSync(formatDateTime(snapshot.lastSyncAt))}
            onPress={() => onGoTo(toHandle > 0 ? 'issues' : 'sync')}
            testID="complete-sync"
          />
        </Card>
      </Section>
      {!blocked ? <Text style={[styles.note, { color: palette.muted }]}>{fr.completion.note}</Text> : null}
      {asksReason ? <TextField label={fr.completion.reason(summary.requiresReason)} value={reason} onChangeText={(value) => { setReason(value); setError(null) }} multiline maxLength={500} testID="complete-reason" /> : null}
      {error ? <Banner tone="danger" message={error} testID="complete-error" /> : null}
      <ActionRow>
        <Button label={fr.completion.cancel} variant="secondary" onPress={onCancel} testID="complete-cancel" />
        <Button label={fr.completion.confirm} busy={busy} disabled={blocked} onPress={() => { void confirm() }} testID="complete-confirm" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  note: { ...type.small },
})
