import { useState } from 'react'
import { Modal, StyleSheet, Text } from 'react-native'

import { fr } from '@/i18n/fr'
import { Banner, Button, font, SheetScroll, spacing, TextField, usePalette } from '@/ui'

interface DepartSheetProps {
  visible: boolean
  /** Colis de la tournée pas encore chargés (en attente compris comme chargés). */
  missing: number
  onDepart: (partial: boolean, reason: string | null) => Promise<void>
  onCancel: () => void
}

/** Valider le chargement : départ complet, ou partiel avec un motif. */
export function DepartSheet({ visible, missing, onDepart, onCancel }: DepartSheetProps) {
  const palette = usePalette()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    const text = reason.trim() === '' ? null : reason.trim()
    if (missing > 0 && text === null) return setError(fr.driver.depart.reasonRequired)
    setBusy(true)
    try {
      await onDepart(missing > 0, text)
      setReason('')
      setError(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onCancel}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.driver.depart.title}</Text>
        {missing > 0 ? <Banner tone="warning" message={fr.driver.depart.missing(missing)} /> : null}
        {missing > 0 ? <TextField label={fr.driver.depart.reason} value={reason} onChangeText={setReason} multiline maxLength={500} testID="depart-reason" /> : null}
        {error ? <Banner tone="danger" message={error} testID="depart-error" /> : null}
        <Button label={fr.driver.depart.confirm} busy={busy} onPress={confirm} testID="depart-confirm" />
        <Button label={fr.driver.depart.cancel} variant="secondary" onPress={onCancel} />
      </SheetScroll>
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
})
