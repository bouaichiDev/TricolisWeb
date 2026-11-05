import { useCallback, useState } from 'react'

import type { Photo } from '@/depot/receptions/commands'
import type { ProofInput, ServiceView } from '@/driver/delivery/types'
import type { DraftTarget } from '@/driver/resume/drafts'
import { useFormDraft } from '@/driver/resume/useFormDraft'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, CheckRow, FormSheet, PhotoPicker, TextField } from '@/ui'

import { PhotoCapture } from '../depot/PhotoCapture'
import { SignaturePad } from './SignaturePad'

interface ProofSheetProps {
  target: DraftTarget
  service: ServiceView | null
  onSave: (input: ProofInput) => Promise<void>
  onClose: () => void
}

const MAX_PHOTOS = 5

interface ProofDraft {
  recipient: string
  informed: boolean
  signature: Photo | undefined
  unsigned: boolean
  unsignedReason: string
  photos: Photo[]
  remark: string
}

const BLANK = (): ProofDraft => ({ recipient: '', informed: false, signature: undefined, unsigned: false, unsignedReason: '', photos: [], remark: '' })

/**
 * La preuve de livraison d'un service : nom du destinataire, signataire
 * informé, signature tactile ou motif d'absence, photos, remarque. Tout est
 * gardé sur l'appareil et part à la synchronisation (heure de l'appareil).
 */
export function ProofSheet({ service, target, onSave, onClose }: ProofSheetProps) {
  const draft = useFormDraft<ProofDraft>('proof', service === null ? null : target, BLANK)
  const { recipient, informed, signature, unsigned, unsignedReason, photos, remark } = draft.value
  const { update } = draft
  const set = <K extends keyof ProofDraft>(key: K, value: ProofDraft[K]) => update((current) => ({ ...current, [key]: value }))
  const setSignature = useCallback((value: Photo | undefined) => update((current) => ({ ...current, signature: value })), [update])
  const clearSignature = useCallback(() => setSignature(undefined), [setSignature])
  const setPhotos = (change: (current: Photo[]) => Photo[]) => update((current) => ({ ...current, photos: change(current.photos) }))
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function close() {
    void draft.discard()
    setError(null)
    onClose()
  }

  async function save() {
    if (recipient.trim() === '') return setError(fr.delivery.proof.recipientRequired)
    if (!unsigned && signature === undefined) return setError(fr.delivery.proof.signatureRequired)
    if (unsigned && unsignedReason.trim() === '') return setError(fr.delivery.proof.signatureRequired)
    setBusy(true)
    try {
      await onSave({
        recipientName: recipient, signerInformed: informed, signature: unsigned ? undefined : signature,
        noSignatureReason: unsigned ? unsignedReason : null, photos, remark,
      })
      close()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet
      visible={service !== null}
      title={fr.delivery.proof.title}
      subtitle={service?.name}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />}
    >
      <TextField label={fr.delivery.proof.recipient} value={recipient} onChangeText={(value) => set('recipient', value)} testID="proof-recipient" />
      {unsigned ? (
        <TextField label={fr.delivery.proof.noSignatureReason} value={unsignedReason} onChangeText={(value) => set('unsignedReason', value)} multiline testID="proof-no-signature-reason" />
      ) : (
        <>
          <CheckRow label={fr.delivery.proof.informed} checked={informed} onChange={(value) => set('informed', value)} testID="proof-informed" />
          <SignaturePad onSigned={setSignature} onCleared={clearSignature} kept={signature !== undefined} />
        </>
      )}
      <Button label={unsigned ? fr.delivery.proof.withSignature : fr.delivery.proof.noSignature} icon="signature" variant="tertiary" onPress={() => { setSignature(undefined); set('unsigned', !unsigned) }} testID="proof-no-signature" />
      <PhotoPicker
        label={fr.driver.ui.photos}
        photos={photos.map((photo) => ({ key: photo.sha256 }))}
        max={MAX_PHOTOS}
        onAdd={() => setCamera(true)}
        onRemove={(key) => setPhotos((current) => current.filter((photo) => photo.sha256 !== key))}
        testID="proof-photo"
      />
      <TextField label={fr.delivery.proof.remark} value={remark} onChangeText={(value) => set('remark', value)} multiline maxLength={500} />
      {error ? <Banner tone="danger" message={error} testID="proof-error" /> : null}
      <ActionRow>
        <Button label={fr.delivery.proof.cancel} variant="secondary" onPress={close} />
        <Button label={fr.delivery.proof.save} busy={busy} onPress={() => { void save() }} testID="proof-save" />
      </ActionRow>
    </FormSheet>
  )
}
