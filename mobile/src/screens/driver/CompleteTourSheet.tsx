import { useState } from 'react'
import { Modal, StyleSheet, Text } from 'react-native'

import type { CompletionView } from '@/driver/completion/types'
import { fr } from '@/i18n/fr'
import { Banner, Button, font, SheetScroll, spacing, TextField, usePalette } from '@/ui'
import { failureMessage } from '@/runtime/storageMessage'

import { CompletionSummaryList } from './CompletionSummaryList'

interface CompleteTourSheetProps {
  visible: boolean
  view: CompletionView
  label: (code: string) => string
  onConfirm: (reason: string | null) => Promise<void>
  onCancel: () => void
}

/**
 * Le récapitulatif avant de terminer la tournée : un point bloquant empêche de
 * confirmer et dit pourquoi ; une anomalie demande un motif si les règles l'exigent.
 * Confirmer écrit la clôture sur l'appareil, le serveur reste seul à la valider.
 */
export function CompleteTourSheet({ visible, view, label, onConfirm, onCancel }: CompleteTourSheetProps) {
  const palette = usePalette()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { summary, state } = view
  const refused = state.kind === 'refused' ? state.message : null
  const blocked = summary === null || summary.blocking.length > 0
  const asksReason = !blocked && (summary.requiresReason || Object.keys(summary.anomalies).length > 0 || refused !== null)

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
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.completion.title(view.number ?? '')}</Text>
        {refused !== null ? <Banner tone="danger" message={fr.completion.refused(refused)} testID="complete-refused" /> : null}
        {summary !== null ? <CompletionSummaryList summary={summary} label={label} /> : <Banner tone="warning" message={fr.driver.notFound} />}
        {!blocked ? <Text style={{ color: palette.muted }}>{fr.completion.note}</Text> : null}
        {asksReason ? <TextField label={fr.completion.reason(summary.requiresReason)} value={reason} onChangeText={setReason} multiline maxLength={500} testID="complete-reason" /> : null}
        {error ? <Banner tone="danger" message={error} testID="complete-error" /> : null}
        <Button label={fr.completion.confirm} busy={busy} disabled={blocked} onPress={() => { void confirm() }} testID="complete-confirm" />
        <Button label={fr.completion.cancel} variant="secondary" onPress={onCancel} testID="complete-cancel" />
      </SheetScroll>
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
})
