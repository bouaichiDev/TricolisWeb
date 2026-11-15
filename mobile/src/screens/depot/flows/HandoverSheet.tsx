import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { Photo } from '@/depot/entryMode'
import { type HandoverInput, IDENTITY_TYPES, type IdentityType, RECIPIENT_ROLES, type RecipientRole } from '@/depot/pickups/types'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, FormSheet, PhotoPicker, SignaturePad, spacing, Text, TextField, type, usePalette } from '@/ui'

import { ChoiceChip } from '../../driver/ChoiceChip'
import { PhotoCapture } from '../PhotoCapture'

const t = fr.depotPickups.sheet

interface HandoverSheetProps {
  visible: boolean
  /** Colis encore attendus et non scannés : la remise est partielle, un motif est exigé. */
  missing: number
  onSave: (input: Omit<HandoverInput, 'handed'>) => Promise<void>
  onClose: () => void
}

/**
 * La remise au bénéficiaire : son nom et son rôle (client ou mandataire), la pièce présentée réduite à son type et ses
 * 4 derniers caractères (jamais le numéro entier ni une photo de la pièce), le motif des manquants, la signature
 * obligatoire, des photos facultatives. Tout est gardé sur l'appareil et part à la synchronisation.
 */
export function HandoverSheet({ visible, missing, onSave, onClose }: HandoverSheetProps) {
  const palette = usePalette()
  const [name, setName] = useState('')
  const [role, setRole] = useState<RecipientRole>('customer')
  const [identity, setIdentity] = useState<IdentityType | null>(null)
  const [last4, setLast4] = useState('')
  const [reason, setReason] = useState('')
  const [signature, setSignature] = useState<Photo | undefined>(undefined)
  const [photos, setPhotos] = useState<Photo[]>([])
  const [remark, setRemark] = useState('')
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const clearSignature = useCallback(() => setSignature(undefined), [])

  async function save() {
    if (signature === undefined) return setError(t.signatureRequired)
    setBusy(true)
    try {
      await onSave({ recipientName: name, recipientRole: role, identityType: identity, identityLast4: identity === null ? null : last4, missingReason: missing > 0 ? reason : null, signature, photos, remark })
      onClose()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet visible={visible} title={t.title} onClose={onClose} after={<PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />}>
      <TextField label={t.recipient} value={name} onChangeText={setName} maxLength={120} testID="handover-name" />
      <Text style={[type.label, { color: palette.muted }]}>{t.role}</Text>
      <View style={styles.chips}>
        {RECIPIENT_ROLES.map((value) => <ChoiceChip key={value} label={t.roles[value]} selected={role === value} onPress={() => setRole(value)} testID={`handover-role-${value}`} />)}
      </View>
      <Text style={[type.label, { color: palette.muted }]}>{t.identity}</Text>
      <View style={styles.chips}>
        <ChoiceChip label={t.noIdentity} selected={identity === null} onPress={() => setIdentity(null)} testID="handover-identity-none" />
        {IDENTITY_TYPES.map((value) => <ChoiceChip key={value} label={t.identityTypes[value]} selected={identity === value} onPress={() => setIdentity(value)} testID={`handover-identity-${value}`} />)}
      </View>
      {identity !== null ? <TextField label={t.last4} value={last4} onChangeText={(value) => setLast4(value.replace(/[^A-Za-z0-9]/g, '').slice(-4))} maxLength={4} autoCapitalize="characters" testID="handover-last4" /> : null}
      <Text style={[type.caption, { color: palette.muted }]}>{t.privacy}</Text>
      {missing > 0 ? <Banner tone="warning" message={t.missing(missing)} testID="handover-partial" /> : null}
      {missing > 0 ? <TextField label={t.missingReason} value={reason} onChangeText={setReason} multiline maxLength={500} testID="handover-missing-reason" /> : null}
      <Text style={[type.label, { color: palette.muted }]}>{t.signature}</Text>
      <SignaturePad onSigned={setSignature} onCleared={clearSignature} kept={signature !== undefined} />
      <PhotoPicker label={t.photos} photos={photos.map((photo) => ({ key: photo.sha256 }))} max={5} onAdd={() => setCamera(true)}
        onRemove={(key) => setPhotos((current) => current.filter((photo) => photo.sha256 !== key))} testID="handover-photo" />
      <TextField label={t.remark} value={remark} onChangeText={setRemark} multiline maxLength={500} />
      {error ? <Banner tone="danger" message={error} testID="handover-error" /> : null}
      <ActionRow>
        <Button label={t.cancel} variant="secondary" onPress={onClose} />
        <Button label={t.save} busy={busy} onPress={() => { void save() }} testID="handover-save" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } })
