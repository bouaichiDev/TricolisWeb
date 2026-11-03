import { useState } from 'react'
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import { MAX_PHOTOS } from '@/driver/returns/commands'
import type { ReturnCondition, TruckLine, UnloadInput } from '@/driver/returns/types'
import { fr } from '@/i18n/fr'
import { Banner, Button, font, spacing, TextField, usePalette } from '@/ui'
import { failureMessage } from '@/runtime/storageMessage'

import { PhotoCapture } from '../depot/PhotoCapture'

interface UnloadSheetProps {
  line: TruckLine | null
  /** États servis par l'API (`settings.returns.conditions`). */
  conditions: ReturnCondition[]
  onSave: (input: UnloadInput) => Promise<void>
  onClose: () => void
}

/** Décharger un colis : état constaté (configuré), motif quand l'état l'exige, photos chiffrées sur l'appareil. */
export function UnloadSheet({ line, conditions, onSave, onClose }: UnloadSheetProps) {
  const palette = usePalette()
  const [condition, setCondition] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = conditions.find((entry) => entry.code === condition) ?? conditions[0] ?? null
  const code = line?.package.barcode ?? line?.package.id ?? ''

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
    <Modal visible={line !== null} animationType="slide" onRequestClose={close}>
      <ScrollView contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.returns.sheet.title(code)}</Text>
        <Text style={{ color: palette.muted }}>{fr.returns.sheet.condition}</Text>
        <View style={styles.row}>
          {conditions.map((entry) => (
            <Button key={entry.code} label={entry.label} variant={entry.code === chosen?.code ? 'primary' : 'secondary'} onPress={() => setCondition(entry.code)} testID={`unload-condition-${entry.code}`} />
          ))}
        </View>
        <TextField label={fr.returns.sheet.reason(chosen?.requiresReason ?? false)} value={reason} onChangeText={setReason} multiline maxLength={2000} testID="unload-reason" />
        {photos.length < MAX_PHOTOS ? <Button label={fr.returns.sheet.photo(photos.length)} variant="secondary" onPress={() => setCamera(true)} testID="unload-photo" /> : null}
        {error ? <Banner tone="danger" message={error} testID="unload-error" /> : null}
        <Button label={fr.returns.sheet.save} busy={busy} onPress={() => { void save() }} testID="unload-save" />
        <Button label={fr.returns.sheet.cancel} variant="secondary" onPress={close} />
      </ScrollView>
      <PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
  row: { gap: spacing.sm },
})
