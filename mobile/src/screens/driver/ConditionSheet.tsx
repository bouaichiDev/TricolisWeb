import { useState } from 'react'
import { StyleSheet } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import { MAX_PHOTOS } from '@/driver/returns/commands'
import type { ReturnCondition, UnloadInput } from '@/driver/returns/types'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, FormSheet, PhotoPicker, Text, TextField, type, usePalette } from '@/ui'

import { PhotoCapture } from '../depot/PhotoCapture'
import { ChoiceChip, ChoiceRow } from './ChoiceChip'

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

/** Rendre un colis au dépôt : état constaté (configuré), motif quand l'état l'exige, photos chiffrées sur l'appareil (une tuile, pas d'aperçu en clair). */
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
    <FormSheet
      visible={visible}
      title={title}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />}
    >
      <Text style={[styles.label, { color: palette.text }]}>{fr.returns.sheet.condition}</Text>
      <ChoiceRow>
        {conditions.map((entry) => (
          <ChoiceChip key={entry.code} label={entry.label} selected={entry.code === chosen?.code} onPress={() => setCondition(entry.code)} testID={`${testPrefix}-condition-${entry.code}`} />
        ))}
      </ChoiceRow>
      <TextField label={fr.returns.sheet.reason(chosen?.requiresReason ?? false)} value={reason} onChangeText={setReason} multiline maxLength={2000} testID={`${testPrefix}-reason`} />
      <PhotoPicker
        label={fr.driver.ui.photos}
        photos={photos.map((photo) => ({ key: photo.sha256 }))}
        max={MAX_PHOTOS}
        onAdd={() => setCamera(true)}
        onRemove={(key) => setPhotos((current) => current.filter((photo) => photo.sha256 !== key))}
        testID={`${testPrefix}-photo`}
      />
      {error ? <Banner tone="danger" message={error} testID={`${testPrefix}-error`} /> : null}
      <ActionRow>
        <Button label={fr.returns.sheet.cancel} variant="secondary" onPress={close} testID={`${testPrefix}-cancel`} />
        <Button label={saveLabel} busy={busy} onPress={() => { void save() }} testID={`${testPrefix}-save`} />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  label: { ...type.label },
})
