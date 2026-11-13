import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { MAX_PHOTOS, type Photo, withPhoto } from '@/depot/entryMode'
import type { LineView } from '@/depot/tours/types'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, Chip, FormSheet, PhotoPicker, spacing, TextField } from '@/ui'

import { PhotoCapture } from './PhotoCapture'

interface PrepareLineSheetProps {
  line: LineView | null
  /** Les états proposés : les cibles servies (`settings.prepare.targets`), sauf « à préparer ». */
  statuses: Referentials['statuses']
  onSave: (status: string, comment: string | null, photos: Photo[]) => Promise<void>
  onClose: () => void
}

/** La fiche de préparation d'un colis : état, commentaire (exigé par certains états), jusqu'à cinq photos (sans doublon). */
export function PrepareLineSheet({ line, statuses, onSave, onClose }: PrepareLineSheetProps) {
  const [status, setStatus] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = statuses.find((entry) => entry.code === (status ?? line?.shown))

  function close() {
    setStatus(null)
    setComment('')
    setPhotos([])
    setError(null)
    onClose()
  }

  async function save() {
    if (chosen === undefined) return
    const text = comment.trim() === '' ? null : comment.trim()
    if (chosen.requiresReason && text === null) return setError(fr.tours.sheet.commentRequired(chosen.label))
    setBusy(true)
    try {
      await onSave(chosen.code, text, photos)
      close()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet
      visible={line !== null}
      title={fr.tours.sheet.title(line?.package.barcode ?? '')}
      subtitle={line ? fr.tours.stop(line.stop.sequence, line.stop.name, line.stop.city) : null}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={(taken) => setPhotos((current) => withPhoto(current, taken))} onClose={() => setCamera(false)} />}
    >
        <View style={styles.row}>
          {statuses.map((entry) => (
            <Chip key={entry.code} label={entry.label} selected={entry.code === chosen?.code} onPress={() => setStatus(entry.code)} testID={`status-${entry.code}`} />
          ))}
        </View>
        <TextField label={fr.tours.sheet.comment} value={comment} onChangeText={setComment} multiline maxLength={500} testID="prepare-comment" />
        <PhotoPicker
          label={fr.depotReception.photos.title}
          photos={photos.map((photo) => ({ key: photo.sha256 }))}
          max={MAX_PHOTOS}
          onAdd={() => setCamera(true)}
          onRemove={(key) => setPhotos((current) => current.filter((photo) => photo.sha256 !== key))}
          testID="prepare-photo"
        />
        {error ? <Banner tone="danger" message={error} testID="prepare-error" /> : null}
      <ActionRow>
        <Button label={fr.tours.sheet.cancel} variant="secondary" onPress={close} />
        <Button label={fr.tours.sheet.save} icon="check" busy={busy} disabled={chosen === undefined} onPress={save} testID="prepare-save" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
