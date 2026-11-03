import { useState } from 'react'
import { Modal, StyleSheet, Text, View } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import type { Condition, Finding, PackageView } from '@/depot/receptions/types'
import { fr } from '@/i18n/fr'
import { Banner, Button, font, SheetScroll, spacing, TextField, usePalette } from '@/ui'
import { failureMessage } from '@/runtime/storageMessage'

import { PhotoCapture } from './PhotoCapture'

interface CheckPackageSheetProps {
  pkg: PackageView | null
  onSave: (found: Finding, photo?: Photo) => Promise<void>
  onClose: () => void
}

/** La fiche de constat d'un colis : présence, état, commentaire, photo. */
export function CheckPackageSheet({ pkg, onSave, onClose }: CheckPackageSheetProps) {
  const palette = usePalette()
  const [presence, setPresence] = useState<Finding['presence']>('received')
  const [condition, setCondition] = useState<Condition>('intact')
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

  const choice = (label: string, active: boolean, onPress: () => void, testID: string) => (
    <Button label={label} variant={active ? 'primary' : 'secondary'} onPress={onPress} testID={testID} />
  )

  return (
    <Modal visible={pkg !== null} animationType="slide" onRequestClose={() => { reset(); onClose() }}>
      <SheetScroll contentContainerStyle={[styles.content, { backgroundColor: palette.background }]} keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={[styles.title, { color: palette.text }]}>{fr.receptions.check.title(pkg?.barcode ?? '')}</Text>
        {pkg?.description ? <Text style={{ color: palette.muted }}>{pkg.description}</Text> : null}
        <View style={styles.row}>
          {choice(fr.receptions.presence.received, presence === 'received', () => setPresence('received'), 'presence-received')}
          {choice(fr.receptions.presence.missing, presence === 'missing', () => setPresence('missing'), 'presence-missing')}
        </View>
        {presence === 'received' ? (
          <View style={styles.row}>
            {choice(fr.receptions.condition.intact, condition === 'intact', () => setCondition('intact'), 'condition-intact')}
            {choice(fr.receptions.condition.damaged, condition === 'damaged', () => setCondition('damaged'), 'condition-damaged')}
          </View>
        ) : null}
        <TextField label={fr.receptions.check.comment} value={comment} onChangeText={setComment} multiline maxLength={500} testID="check-comment" />
        <Button label={photo ? fr.receptions.check.photoTaken : fr.receptions.check.photo} variant="secondary" onPress={() => setCamera(true)} />
        {error ? <Banner tone="danger" message={error} testID="check-error" /> : null}
        <Button label={fr.receptions.check.save} busy={busy} onPress={save} testID="check-save" />
        <Button label={fr.receptions.check.cancel} variant="secondary" onPress={() => { reset(); onClose() }} />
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
