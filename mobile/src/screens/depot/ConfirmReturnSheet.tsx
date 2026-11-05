import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { Photo } from '@/depot/receptions/commands'
import { MAX_PHOTOS } from '@/depot/returns/commands'
import type { ConfirmInput, ReturnCondition, ReturnLineView } from '@/depot/returns/types'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, Chip, FormSheet, spacing, Text, TextField, type, usePalette } from '@/ui'

import { PhotoCapture } from './PhotoCapture'

const t = fr.depotReturns.sheet

interface ConfirmReturnSheetProps {
  line: ReturnLineView | null
  /** États servis par l'API (`settings.returns.conditions`). */
  conditions: ReturnCondition[]
  onSave: (input: ConfirmInput) => Promise<void>
  onClose: () => void
}

/**
 * Confirmer physiquement un colis revenu : ce que le chauffeur a déclaré,
 * l'état constaté au dépôt (configuré, celui du chauffeur proposé d'abord),
 * le motif quand l'état l'exige, l'emplacement où le ranger (scanné ou
 * saisi, facultatif), des photos chiffrées sur l'appareil.
 */
export function ConfirmReturnSheet({ line, conditions, onSave, onClose }: ConfirmReturnSheetProps) {
  const palette = usePalette()
  const [condition, setCondition] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [location, setLocation] = useState('')
  const [photos, setPhotos] = useState<Photo[]>([])
  const [camera, setCamera] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const said = conditions.find((entry) => entry.code === line?.unloadCondition) ?? null
  const chosen = conditions.find((entry) => entry.code === condition) ?? said ?? conditions[0] ?? null
  const code = line?.barcode ?? line?.packageId ?? ''

  function close() {
    setCondition(null); setReason(''); setLocation(''); setPhotos([]); setError(null)
    onClose()
  }

  async function save() {
    if (chosen === null) return setError(t.noConditions)
    setBusy(true)
    try {
      await onSave({ condition: chosen.code, reason, locationCode: location.trim() === '' ? null : location, photos })
      close()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet
      visible={line !== null}
      title={t.title(code)}
      onClose={close}
      after={<PhotoCapture visible={camera} onTaken={(photo) => setPhotos((current) => [...current, photo])} onClose={() => setCamera(false)} />}
    >
        {line ? <Text style={[styles.detail, { color: line.unloadedAt === null ? palette.warning : palette.muted }]}>{t.driverSaid(said?.label ?? line.unloadCondition)}</Text> : null}
        <Text style={[styles.label, { color: palette.text }]}>{t.condition}</Text>
        <View style={styles.row}>
          {conditions.map((entry) => (
            <Chip key={entry.code} label={entry.label} selected={entry.code === chosen?.code} onPress={() => setCondition(entry.code)} testID={`confirm-condition-${entry.code}`} />
          ))}
        </View>
        <TextField label={t.reason(chosen?.requiresReason ?? false)} value={reason} onChangeText={setReason} multiline maxLength={2000} testID="confirm-reason" />
        <TextField label={t.location} icon="mapPin" value={location} onChangeText={setLocation} autoCapitalize="characters" autoCorrect={false} maxLength={128} testID="confirm-location" />
        {photos.length < MAX_PHOTOS ? <Button label={t.photo(photos.length)} icon="camera" variant="secondary" onPress={() => setCamera(true)} testID="confirm-photo" /> : null}
        {error ? <Banner tone="danger" message={error} testID="confirm-error" /> : null}
      <ActionRow>
        <Button label={t.cancel} variant="secondary" onPress={close} />
        <Button label={t.save} icon="packageCheck" busy={busy} onPress={() => { void save() }} testID="confirm-save" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, padding: spacing.lg, gap: spacing.md },
  title: { ...type.title },
  detail: { ...type.small },
  label: { ...type.label },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm },
  action: { flex: 1 },
})
