import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { DepotClaimInput } from '@/depot/claims/commands'
import { MAX_PHOTOS, type Photo, withPhoto } from '@/depot/entryMode'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, Chip, FormSheet, PhotoPicker, spacing, Text, TextField, type, usePalette } from '@/ui'

import { PhotoCapture } from './PhotoCapture'

const t = fr.depotRefusal.claim

interface DepotClaimSheetProps {
  /** Code du colis visé ; `null` : la fiche est fermée. */
  code: string | null
  /** Types servis par l'API (`settings.claims.types`). */
  types: { code: string; label: string }[]
  onSave: (input: DepotClaimInput) => Promise<void>
  onClose: () => void
}

/** Une réclamation ouverte au dépôt sur un colis : type configuré, description obligatoire, photos. */
export function DepotClaimSheet({ code, types, onSave, onClose }: DepotClaimSheetProps) {
  const palette = usePalette()
  const [claimType, setClaimType] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = claimType ?? types[0]?.code ?? null

  function close() {
    setClaimType(null)
    setDescription('')
    setPhotos([])
    setError(null)
    onClose()
  }

  async function save() {
    if (chosen === null) return setError(t.noTypes)
    if (description.trim().length < 3) return setError(t.descriptionRequired)
    setBusy(true)
    try {
      await onSave({ claimType: chosen, description, photos })
      close()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet
      visible={code !== null}
      title={t.title(code ?? '')}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={(taken) => setPhotos((current) => withPhoto(current, taken))} onClose={() => setCamera(false)} />}
    >
      {types.length === 0 ? <Banner tone="warning" message={t.noTypes} testID="claim-no-types" /> : (
        <View style={styles.block}>
          <Text style={[styles.label, { color: palette.text }]}>{t.type}</Text>
          <View style={styles.row}>
            {types.map((entry) => (
              <Chip key={entry.code} label={entry.label} selected={entry.code === chosen} onPress={() => setClaimType(entry.code)} testID={`claim-type-${entry.code}`} />
            ))}
          </View>
        </View>
      )}
      <TextField label={t.description} value={description} onChangeText={setDescription} multiline maxLength={2000} testID="claim-description" />
      <PhotoPicker
        label={fr.depotReception.photos.title}
        photos={photos.map((photo) => ({ key: photo.sha256 }))}
        max={MAX_PHOTOS}
        onAdd={() => setCamera(true)}
        onRemove={(key) => setPhotos((current) => current.filter((photo) => photo.sha256 !== key))}
        testID="claim-photo"
      />
      {error ? <Banner tone="danger" message={error} testID="claim-error" /> : null}
      <ActionRow>
        <Button label={t.cancel} variant="secondary" onPress={close} />
        <Button label={t.save} icon="alert" busy={busy} onPress={save} testID="claim-save" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  label: { ...type.label },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
