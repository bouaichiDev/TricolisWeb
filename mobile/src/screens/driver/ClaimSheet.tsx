import { useState } from 'react'
import { StyleSheet } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import type { ClaimInput, ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, FormSheet, PhotoPicker, Text, TextField, type, usePalette } from '@/ui'

import { PhotoCapture } from '../depot/PhotoCapture'
import { ChoiceChip, ChoiceRow } from './ChoiceChip'

const MAX_PHOTOS = 5

interface ClaimSheetProps {
  service: ServiceView | null
  /** Types servis par l'API (`settings.claims.types`). */
  types: { code: string; label: string }[]
  onSave: (input: ClaimInput) => Promise<void>
  onClose: () => void
}

/** Une réclamation sur un service : type configuré, article concerné ou le service, description, photos. */
export function ClaimSheet({ service, types, onSave, onClose }: ClaimSheetProps) {
  const palette = usePalette()
  const [claimType, setClaimType] = useState<string | null>(null)
  const [article, setArticle] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = claimType ?? types[0]?.code ?? null

  function close() {
    setClaimType(null); setArticle(null); setDescription(''); setPhotos([]); setError(null)
    onClose()
  }

  async function save() {
    if (chosen === null) return setError(fr.service.claim.noTypes)
    setBusy(true)
    try {
      await onSave({ claimType: chosen, description, orderLineId: article, photos })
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
      title={fr.service.claim.title}
      subtitle={service?.name}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />}
    >
      <Text style={[styles.label, { color: palette.text }]}>{fr.service.claim.type}</Text>
      <ChoiceRow>
        {types.map((entry) => (
          <ChoiceChip key={entry.code} label={entry.label} selected={entry.code === chosen} onPress={() => setClaimType(entry.code)} testID={`claim-type-${entry.code}`} />
        ))}
      </ChoiceRow>
      <Text style={[styles.label, { color: palette.text }]}>{fr.service.claim.subject}</Text>
      <ChoiceRow>
        <ChoiceChip label={fr.service.claim.whole} selected={article === null} onPress={() => setArticle(null)} />
        {(service?.articles ?? []).map((entry) => (
          <ChoiceChip key={entry.orderLineId} label={entry.name ?? entry.orderLineId} selected={article === entry.orderLineId} onPress={() => setArticle(entry.orderLineId)} testID={`claim-article-${entry.orderLineId}`} />
        ))}
      </ChoiceRow>
      <TextField label={fr.service.claim.description} value={description} onChangeText={setDescription} multiline maxLength={2000} testID="claim-description" />
      <PhotoPicker
        label={fr.driver.ui.photos}
        photos={photos.map((photo) => ({ key: photo.sha256 }))}
        max={MAX_PHOTOS}
        onAdd={() => setCamera(true)}
        onRemove={(key) => setPhotos((current) => current.filter((photo) => photo.sha256 !== key))}
        testID="claim-photo"
      />
      {error ? <Banner tone="danger" message={error} testID="claim-error" /> : null}
      <ActionRow>
        <Button label={fr.service.claim.cancel} variant="secondary" onPress={close} />
        <Button label={fr.service.claim.save} busy={busy} onPress={() => { void save() }} testID="claim-save" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  label: { ...type.label },
})
