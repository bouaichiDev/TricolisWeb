import { useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import type { ClaimInput, ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import { Banner, Button, font, SheetScroll, spacing, TextField, usePalette } from '@/ui'
import { failureMessage } from '@/runtime/storageMessage'

import { PhotoCapture } from '../depot/PhotoCapture'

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
  const [type, setType] = useState<string | null>(null)
  const [article, setArticle] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = type ?? types[0]?.code ?? null

  function close() {
    setType(null); setArticle(null); setDescription(''); setPhotos([]); setError(null)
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
    <Modal visible={service !== null} animationType="slide" onRequestClose={close}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.service.claim.title}</Text>
        <Text style={{ color: palette.muted }}>{fr.service.claim.type}</Text>
        <View style={styles.row}>
          {types.map((entry) => (
            <Button key={entry.code} label={entry.label} variant={entry.code === chosen ? 'primary' : 'secondary'} onPress={() => setType(entry.code)} testID={`claim-type-${entry.code}`} />
          ))}
        </View>
        <Text style={{ color: palette.muted }}>{fr.service.claim.subject}</Text>
        <View style={styles.row}>
          <Button label={fr.service.claim.whole} variant={article === null ? 'primary' : 'secondary'} onPress={() => setArticle(null)} />
          {(service?.articles ?? []).map((entry) => (
            <Button key={entry.orderLineId} label={entry.name ?? entry.orderLineId} variant={article === entry.orderLineId ? 'primary' : 'secondary'}
              onPress={() => setArticle(entry.orderLineId)} testID={`claim-article-${entry.orderLineId}`} />
          ))}
        </View>
        <TextField label={fr.service.claim.description} value={description} onChangeText={setDescription} multiline maxLength={2000} testID="claim-description" />
        {photos.length < 5 ? <Button label={fr.service.claim.photo(photos.length)} variant="secondary" onPress={() => setCamera(true)} /> : null}
        {error ? <Banner tone="danger" message={error} testID="claim-error" /> : null}
        <Button label={fr.service.claim.save} busy={busy} onPress={() => { void save() }} testID="claim-save" />
        <Button label={fr.service.claim.cancel} variant="secondary" onPress={close} />
      </SheetScroll>
      <PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
  row: { gap: spacing.sm },
})
