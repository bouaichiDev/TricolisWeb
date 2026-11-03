import { useState } from 'react'
import { Modal, StyleSheet, Text } from 'react-native'

import type { TruckLine } from '@/driver/returns/types'
import { fr } from '@/i18n/fr'
import { Banner, Button, font, SheetScroll, spacing, TextField, usePalette } from '@/ui'
import { failureMessage } from '@/runtime/storageMessage'

interface SubmitReturnSheetProps {
  visible: boolean
  /** Colis encore dans le camion (à livrer, à retourner, pas déchargés). */
  remaining: TruckLine[]
  /** Le message du serveur si la dernière déclaration a été refusée : il sait mieux que l'appareil ce qui reste. */
  refused: string | null
  label: (code: string) => string
  onSubmit: (reason: string | null) => Promise<void>
  onCancel: () => void
}

/** Terminer le déchargement : les colis qui restent dans le camion, et le motif qu'ils exigent. */
export function SubmitReturnSheet({ visible, remaining, refused, label, onSubmit, onCancel }: SubmitReturnSheetProps) {
  const palette = usePalette()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.returns.submit.title}</Text>
        {refused !== null ? <Banner tone="danger" message={fr.returns.submit.refused(refused)} testID="return-submit-refused" /> : null}
        {remaining.length > 0 ? <Banner tone="warning" message={fr.returns.submit.remaining(remaining.length)} testID="return-remaining" /> : refused === null ? <Banner tone="info" message={fr.returns.submit.allOut} /> : null}
        {remaining.map((line) => (
          <Text key={line.id} style={{ color: palette.text }} testID={`return-remaining-${line.package.barcode ?? line.package.id}`}>
            {fr.returns.submit.remainingLine(line.package.barcode ?? line.package.id, label(line.shown), line.replanned === true)}
          </Text>
        ))}
        {remaining.length > 0 || refused !== null ? <TextField label={fr.returns.submit.reason} value={reason} onChangeText={setReason} multiline maxLength={2000} testID="return-reason" /> : null}
        {error ? <Banner tone="danger" message={error} testID="return-error" /> : null}
        <Button label={fr.returns.submit.confirm} busy={busy} onPress={() => { void confirm() }} testID="return-submit" />
        <Button label={fr.returns.submit.cancel} variant="secondary" onPress={onCancel} />
      </SheetScroll>
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
})
