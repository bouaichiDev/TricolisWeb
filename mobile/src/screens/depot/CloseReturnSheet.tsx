import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { CloseReport, ReturnLineView } from '@/depot/returns/types'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, family, FormSheet, spacing, StageBadge, Text, TextField, type, usePalette } from '@/ui'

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
      <View style={styles.codes}>
        {lines.map((line) => <Text key={line.servicePackageId} style={[styles.code, { color: palette.text, backgroundColor: palette.surfaceAlt }]}>{line.barcode ?? line.servicePackageId}</Text>)}
      </View>
    </View>
  ))

  return (
    <FormSheet visible={visible} title={t.title} onClose={onCancel}>
        {report.blocked !== null ? <Banner tone="danger" message={t.blocked[report.blocked]} testID="close-blocked" /> : null}
        {list('missing', t.missing(report.missing.length), report.missing)}
        {list('mismatch', t.mismatch(report.conditionMismatch.length), report.conditionMismatch)}
        {list('not-scanned', t.notScanned(report.notScanned.length), report.notScanned)}
        {clean ? <Banner tone="info" message={t.clean} /> : null}
        {report.waiting > 0 ? <StageBadge stage="device" label={t.waiting(report.waiting)} /> : null}
        <TextField label={t.reason(report.missing.length > 0)} value={reason} onChangeText={setReason} multiline maxLength={2000} testID="close-reason" />
        {error ? <Banner tone="danger" message={error} testID="close-error" /> : null}
      <ActionRow>
        <Button label={t.cancel} variant="secondary" onPress={onCancel} />
        <Button label={t.confirm} icon="lock" busy={busy} disabled={report.blocked !== null} onPress={() => { void confirm() }} testID="close-submit" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.lg, gap: spacing.md },
  title: { ...type.title },
  section: { gap: spacing.sm },
  codes: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  code: { ...type.small, fontFamily: family.semibold, paddingHorizontal: spacing.sm, paddingVertical: spacing.xxs, borderRadius: spacing.xs, overflow: 'hidden' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
})
