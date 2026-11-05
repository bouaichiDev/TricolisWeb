import { useState } from 'react'

import type { Photo } from '@/depot/receptions/commands'
import type { Condition, Finding, PackageView } from '@/depot/receptions/types'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, FormSheet, Segmented, TextField } from '@/ui'

import { PhotoCapture } from './PhotoCapture'

interface CheckPackageSheetProps {
  pkg: PackageView | null
  /** L'état proposé à l'ouverture : « Signaler un problème » part d'un colis abîmé. */
  seed?: Condition
  onSave: (found: Finding, photo?: Photo) => Promise<void>
  onClose: () => void
}

/** La fiche de constat d'un colis : présence, état, commentaire, photo. */
export function CheckPackageSheet({ pkg, seed = 'intact', onSave, onClose }: CheckPackageSheetProps) {
  const [presence, setPresence] = useState<Finding['presence']>('received')
  const [condition, setCondition] = useState<Condition>(seed)
  const [comment, setComment] = useState('')
  const [photo, setPhoto] = useState<Photo | undefined>()
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function reset() {
    setPresence('received')
    setCondition('intact')
    setComment('')
    setPhoto(undefined)
    setError(null)
  }

  async function save() {
    const found: Finding = { presence, condition: presence === 'missing' ? 'unknown' : condition, comment: comment.trim() === '' ? null : comment.trim() }
    if (found.condition === 'damaged' && found.comment === null) return setError(fr.receptions.check.commentRequired)
    setBusy(true)
    try {
      await onSave(found, photo)
      reset()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  const close = () => { reset(); onClose() }

  return (
    <FormSheet
      visible={pkg !== null}
      title={fr.receptions.check.title(pkg?.barcode ?? '')}
      subtitle={pkg?.description ?? null}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={setPhoto} onClose={() => setCamera(false)} />}
    >
      <Segmented
        options={[
          { value: 'received', label: fr.receptions.presence.received, icon: 'packageCheck', testID: 'presence-received' },
          { value: 'missing', label: fr.receptions.presence.missing, icon: 'packageX', testID: 'presence-missing' },
        ]}
        value={presence}
        onChange={setPresence}
      />
      {presence === 'received' ? (
        <Segmented
          options={[
            { value: 'intact', label: fr.receptions.condition.intact, icon: 'check', testID: 'condition-intact' },
            { value: 'damaged', label: fr.receptions.condition.damaged, icon: 'alert', testID: 'condition-damaged' },
          ]}
          value={condition}
          onChange={setCondition}
        />
      ) : null}
      <TextField label={fr.receptions.check.comment} value={comment} onChangeText={setComment} multiline maxLength={500} testID="check-comment" />
      <Button label={photo ? fr.receptions.check.photoTaken : fr.receptions.check.photo} icon={photo ? 'image' : 'camera'} variant="secondary" onPress={() => setCamera(true)} testID="check-photo" />
      {error ? <Banner tone="danger" message={error} testID="check-error" /> : null}
      <ActionRow>
        <Button label={fr.receptions.check.cancel} variant="secondary" onPress={close} />
        <Button label={fr.receptions.check.save} icon="check" busy={busy} onPress={save} testID="check-save" />
      </ActionRow>
    </FormSheet>
  )
}
