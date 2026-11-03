import { useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'

import type { CloseReport, ReturnLineView } from '@/depot/returns/types'
import { fr } from '@/i18n/fr'
import { Banner, Button, font, SheetScroll, spacing, TextField, usePalette } from '@/ui'
import { failureMessage } from '@/runtime/storageMessage'

const t = fr.depotReturns.close

interface CloseReturnSheetProps {
  visible: boolean
  /** Les écarts calculés sur l'appareil (confirmations en attente comprises). */
  report: CloseReport
  onSubmit: (reason: string | null) => Promise<void>
  onCancel: () => void
}

/**
 * Clôturer le retour : les écarts que la clôture constatera — colis non
 * retrouvés (motif exigé), états différents, confirmés sans scan du
 * chauffeur — puis le motif. Le serveur recalcule et reste seul juge.
 */
export function CloseReturnSheet({ visible, report, onSubmit, onCancel }: CloseReturnSheetProps) {
  const palette = usePalette()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const clean = report.missing.length + report.conditionMismatch.length + report.notScanned.length === 0

  async function confirm() {
    setBusy(true)
    try {
      await onSubmit(reason.trim() === '' ? null : reason.trim())
      setReason('')
      setError(null)
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const list = (key: string, title: string, lines: ReturnLineView[]) => (lines.length === 0 ? null : (
    <View style={styles.section} testID={`close-${key}`}>
      <Banner tone="warning" message={title} />
      {lines.map((line) => <Text key={line.servicePackageId} style={{ color: palette.text }}>{line.barcode ?? line.servicePackageId}</Text>)}
    </View>
  ))

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{t.title}</Text>
        {report.blocked !== null ? <Banner tone="danger" message={t.blocked[report.blocked]} testID="close-blocked" /> : null}
        {list('missing', t.missing(report.missing.length), report.missing)}
        {list('mismatch', t.mismatch(report.conditionMismatch.length), report.conditionMismatch)}
        {list('not-scanned', t.notScanned(report.notScanned.length), report.notScanned)}
        {clean ? <Banner tone="info" message={t.clean} /> : null}
        {report.waiting > 0 ? <Text style={{ color: palette.warning }}>{t.waiting(report.waiting)}</Text> : null}
        <TextField label={t.reason(report.missing.length > 0)} value={reason} onChangeText={setReason} multiline maxLength={2000} testID="close-reason" />
        {error ? <Banner tone="danger" message={error} testID="close-error" /> : null}
        <Button label={t.confirm} busy={busy} disabled={report.blocked !== null} onPress={() => { void confirm() }} testID="close-submit" />
        <Button label={t.cancel} variant="secondary" onPress={onCancel} />
      </SheetScroll>
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
  section: { gap: spacing.xs },
})
