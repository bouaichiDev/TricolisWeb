import { useState } from 'react'
import { Modal, StyleSheet, Text } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import type { ProofInput, ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import { Banner, Button, font, SheetScroll, spacing, TextField, usePalette } from '@/ui'
import { failureMessage } from '@/runtime/storageMessage'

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
  const palette = usePalette()
  const [recipient, setRecipient] = useState('')
  const [informed, setInformed] = useState(false)
  const [signature, setSignature] = useState<Photo | undefined>()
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
    <Modal visible={service !== null} animationType="slide" onRequestClose={close}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.delivery.proof.title}</Text>
        <Text style={{ color: palette.muted }}>{service?.name ?? ''}</Text>
        <TextField label={fr.delivery.proof.recipient} value={recipient} onChangeText={setRecipient} testID="proof-recipient" />
        {unsigned ? (
          <TextField label={fr.delivery.proof.noSignatureReason} value={unsignedReason} onChangeText={setUnsignedReason} multiline testID="proof-no-signature-reason" />
        ) : (
          <>
            <Button label={fr.delivery.proof.informed} variant={informed ? 'primary' : 'secondary'} onPress={() => setInformed(!informed)} testID="proof-informed" />
            <SignaturePad onSigned={setSignature} onCleared={() => setSignature(undefined)} />
          </>
        )}
        <Button label={unsigned ? fr.delivery.proof.withSignature : fr.delivery.proof.noSignature} variant="secondary" onPress={() => { setSignature(undefined); setUnsigned(!unsigned) }} testID="proof-no-signature" />
        {photos.length < MAX_PHOTOS ? <Button label={fr.delivery.proof.photos(photos.length)} variant="secondary" onPress={() => setCamera(true)} /> : null}
        <TextField label={fr.delivery.proof.remark} value={remark} onChangeText={setRemark} multiline maxLength={500} />
        {error ? <Banner tone="danger" message={error} testID="proof-error" /> : null}
        <Button label={fr.delivery.proof.save} busy={busy} onPress={() => { void save() }} testID="proof-save" />
        <Button label={fr.delivery.proof.cancel} variant="secondary" onPress={close} />
      </SheetScroll>
      <PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
})
