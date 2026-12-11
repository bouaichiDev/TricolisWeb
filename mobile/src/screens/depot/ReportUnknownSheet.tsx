import { useState } from 'react'

import type { Photo } from '@/depot/entryMode'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, FormSheet, PhotoPicker, TextField } from '@/ui'

import { PhotoCapture } from './PhotoCapture'

const t = fr.depotReception.exceptions

interface ReportUnknownSheetProps {
  /** Le code refusé (« colis inconnu ») à signaler, ou `null` : fermée. */
  code: string | null
  onSave: (comment: string | null, photo?: Photo) => Promise<void>
  onClose: () => void
}

/**
 * Signaler un colis inconnu : un commentaire et une photo, facultatifs. Rien n'est créé :
 * le signalement part à la synchronisation, le responsable le traitera.
 */
export function ReportUnknownSheet({ code, onSave, onClose }: ReportUnknownSheetProps) {
  const [comment, setComment] = useState('')
  const [photo, setPhoto] = useState<Photo | undefined>()
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function close() {
    setComment('')
    setPhoto(undefined)
    setError(null)
    onClose()
  }

  async function save() {
    setBusy(true)
    try {
      await onSave(comment.trim() === '' ? null : comment.trim(), photo)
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
      title={t.sheetTitle(code ?? '')}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={setPhoto} onClose={() => setCamera(false)} />}
    >
      <Banner tone="info" message={t.hint} />
      <TextField label={t.comment} value={comment} onChangeText={setComment} multiline maxLength={500} testID="report-comment" />
      <PhotoPicker
        label={t.photo}
        photos={photo ? [{ key: photo.sha256 }] : []}
        max={1}
        onAdd={() => setCamera(true)}
        onRemove={() => setPhoto(undefined)}
        testID="report-photo"
      />
      {error ? <Banner tone="danger" message={error} testID="report-error" /> : null}
      <ActionRow>
        <Button label={t.cancel} variant="secondary" onPress={close} />
        <Button label={t.save} icon="alert" busy={busy} onPress={() => { void save() }} testID="report-save" />
      </ActionRow>
    </FormSheet>
  )
}
