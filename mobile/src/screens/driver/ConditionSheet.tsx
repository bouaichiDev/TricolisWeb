import { useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import { MAX_PHOTOS } from '@/driver/returns/commands'
import type { ReturnCondition, UnloadInput } from '@/driver/returns/types'
import { fr } from '@/i18n/fr'
import { Banner, Button, font, SheetScroll, spacing, TextField, usePalette } from '@/ui'
import { failureMessage } from '@/runtime/storageMessage'

import { PhotoCapture } from '../depot/PhotoCapture'

interface ConditionSheetProps {
  visible: boolean
  title: string
  saveLabel: string
  /** États servis par l'API (`settings.returns.conditions`). */
  conditions: ReturnCondition[]
  /** Le début des `testID` de la fiche : `unload`, `restitution`. */
  testPrefix: string
  onSave: (input: UnloadInput) => Promise<void>
  onClose: () => void
}

/** Rendre un colis au dépôt : état constaté (configuré), motif quand l'état l'exige, photos chiffrées sur l'appareil. */
export function ConditionSheet({ visible, title, saveLabel, conditions, testPrefix, onSave, onClose }: ConditionSheetProps) {
  const palette = usePalette()
  const [condition, setCondition] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = conditions.find((entry) => entry.code === condition) ?? conditions[0] ?? null

  function close() {
    setCondition(null); setReason(''); setPhotos([]); setError(null)
    onClose()
  }

  async function save() {
    if (chosen === null) return setError(fr.returns.sheet.noConditions)
    setBusy(true)
    try {
      await onSave({ condition: chosen.code, reason, photos })
      close()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={close}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{title}</Text>
        <Text style={{ color: palette.muted }}>{fr.returns.sheet.condition}</Text>
        <View style={styles.row}>
          {conditions.map((entry) => (
            <Button key={entry.code} label={entry.label} variant={entry.code === chosen?.code ? 'primary' : 'secondary'} onPress={() => setCondition(entry.code)} testID={`${testPrefix}-condition-${entry.code}`} />
          ))}
        </View>
        <TextField label={fr.returns.sheet.reason(chosen?.requiresReason ?? false)} value={reason} onChangeText={setReason} multiline maxLength={2000} testID={`${testPrefix}-reason`} />
        {photos.length < MAX_PHOTOS ? <Button label={fr.returns.sheet.photo(photos.length)} variant="secondary" onPress={() => setCamera(true)} testID={`${testPrefix}-photo`} /> : null}
        {error ? <Banner tone="danger" message={error} testID={`${testPrefix}-error`} /> : null}
        <Button label={saveLabel} busy={busy} onPress={() => { void save() }} testID={`${testPrefix}-save`} />
        <Button label={fr.returns.sheet.cancel} variant="secondary" onPress={close} testID={`${testPrefix}-cancel`} />
      </SheetScroll>
      <PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
  row: { gap: spacing.sm },
})
