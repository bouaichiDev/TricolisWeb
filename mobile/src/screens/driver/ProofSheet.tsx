import { useCallback, useState } from 'react'

import type { Photo } from '@/depot/receptions/commands'
import type { ProofInput, ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, CheckRow, FormSheet, PhotoPicker, TextField } from '@/ui'

import { PhotoCapture } from '../depot/PhotoCapture'
import { SignaturePad } from './SignaturePad'

interface ProofSheetProps {
  service: ServiceView | null
  onSave: (input: ProofInput) => Promise<void>
  onClose: () => void
}

const MAX_PHOTOS = 5

/**
 * La preuve de livraison d'un service : nom du destinataire, signataire
 * informé, signature tactile ou motif d'absence, photos, remarque. Tout est
 * gardé sur l'appareil et part à la synchronisation (heure de l'appareil).
 */
export function ProofSheet({ service, onSave, onClose }: ProofSheetProps) {
  const [recipient, setRecipient] = useState('')
  const [informed, setInformed] = useState(false)
  const [signature, setSignature] = useState<Photo | undefined>()
  const clearSignature = useCallback(() => setSignature(undefined), [])
  const [unsigned, setUnsigned] = useState(false)
  const [unsignedReason, setUnsignedReason] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [remark, setRemark] = useState('')
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function close() {
    setRecipient(''); setInformed(false); setSignature(undefined); setUnsigned(false); setUnsignedReason(''); setPhotos([]); setRemark(''); setError(null)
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
      <TextField label={fr.delivery.proof.recipient} value={recipient} onChangeText={setRecipient} testID="proof-recipient" />
      {unsigned ? (
        <TextField label={fr.delivery.proof.noSignatureReason} value={unsignedReason} onChangeText={setUnsignedReason} multiline testID="proof-no-signature-reason" />
      ) : (
        <>
          <CheckRow label={fr.delivery.proof.informed} checked={informed} onChange={setInformed} testID="proof-informed" />
          <SignaturePad onSigned={setSignature} onCleared={clearSignature} />
        </>
      )}
      <Button label={unsigned ? fr.delivery.proof.withSignature : fr.delivery.proof.noSignature} icon="signature" variant="tertiary" onPress={() => { setSignature(undefined); setUnsigned(!unsigned) }} testID="proof-no-signature" />
      <PhotoPicker
        label={fr.driver.ui.photos}
        photos={photos.map((photo) => ({ key: photo.sha256 }))}
        max={MAX_PHOTOS}
        onAdd={() => setCamera(true)}
        onRemove={(key) => setPhotos((current) => current.filter((photo) => photo.sha256 !== key))}
        testID="proof-photo"
      />
      <TextField label={fr.delivery.proof.remark} value={remark} onChangeText={setRemark} multiline maxLength={500} />
      {error ? <Banner tone="danger" message={error} testID="proof-error" /> : null}
      <ActionRow>
        <Button label={fr.delivery.proof.cancel} variant="secondary" onPress={close} />
        <Button label={fr.delivery.proof.save} busy={busy} onPress={() => { void save() }} testID="proof-save" />
      </ActionRow>
    </FormSheet>
  )
}
