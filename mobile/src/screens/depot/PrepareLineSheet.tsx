import { useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import type { LineView } from '@/depot/tours/types'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Banner, Button, font, SheetScroll, spacing, TextField, usePalette } from '@/ui'
import { failureMessage } from '@/runtime/storageMessage'

import { PhotoCapture } from './PhotoCapture'

interface PrepareLineSheetProps {
  line: LineView | null
  /** Les états proposés : les cibles servies (`settings.prepare.targets`), sauf « à préparer ». */
  statuses: Referentials['statuses']
  onSave: (status: string, comment: string | null, photo?: Photo) => Promise<void>
  onClose: () => void
}

/** La fiche de préparation d'un colis : état, commentaire (exigé par certains états), photo. */
export function PrepareLineSheet({ line, statuses, onSave, onClose }: PrepareLineSheetProps) {
  const palette = usePalette()
  const [status, setStatus] = useState<string | null>(null)
  const [comment, setComment] = useState('')
  const [photo, setPhoto] = useState<Photo | undefined>()
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = statuses.find((entry) => entry.code === (status ?? line?.shown))

  function close() {
    setStatus(null)
    setComment('')
    setPhoto(undefined)
    setError(null)
    onClose()
  }

  async function save() {
    if (chosen === undefined) return
    const text = comment.trim() === '' ? null : comment.trim()
    if (chosen.requiresReason && text === null) return setError(fr.tours.sheet.commentRequired(chosen.label))
    setBusy(true)
    try {
      await onSave(chosen.code, text, photo)
      close()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal visible={line !== null} animationType="slide" onRequestClose={close}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.tours.sheet.title(line?.package.barcode ?? '')}</Text>
        {line ? <Text style={{ color: palette.muted }}>{fr.tours.stop(line.stop.sequence, line.stop.name, line.stop.city)}</Text> : null}
        <View style={styles.row}>
          {statuses.map((entry) => (
            <Button key={entry.code} label={entry.label} variant={entry.code === chosen?.code ? 'primary' : 'secondary'} onPress={() => setStatus(entry.code)} testID={`status-${entry.code}`} />
          ))}
        </View>
        <TextField label={fr.tours.sheet.comment} value={comment} onChangeText={setComment} multiline maxLength={500} testID="prepare-comment" />
        <Button label={photo ? fr.receptions.check.photoTaken : fr.receptions.check.photo} variant="secondary" onPress={() => setCamera(true)} />
        {error ? <Banner tone="danger" message={error} testID="prepare-error" /> : null}
        <Button label={fr.tours.sheet.save} busy={busy} onPress={save} testID="prepare-save" />
        <Button label={fr.tours.sheet.cancel} variant="secondary" onPress={close} />
      </SheetScroll>
      <PhotoCapture visible={camera} onTaken={setPhoto} onClose={() => setCamera(false)} />
    </Modal>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.md, gap: spacing.md },
  title: { fontSize: font.title, fontWeight: '700' },
  row: { gap: spacing.sm },
})
