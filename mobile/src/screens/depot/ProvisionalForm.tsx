import { StyleSheet, View } from 'react-native'

import type { Photo } from '@/depot/entryMode'
import { fr } from '@/i18n/fr'
import { Chip, PhotoPicker, Segmented, spacing, Text, TextField, type, usePalette } from '@/ui'

const t = fr.depotProvisional

export interface ProvisionalDraft {
  receptionId: string | null
  externalCode: string
  description: string
  weight: string
  length: string
  width: string
  height: string
  condition: 'intact' | 'damaged'
  location: string
  reason: string
  photos: Photo[]
}

export const BLANK_DRAFT: ProvisionalDraft = { receptionId: null, externalCode: '', description: '', weight: '', length: '', width: '', height: '', condition: 'intact', location: '', reason: '', photos: [] }

interface ProvisionalFormProps {
  draft: ProvisionalDraft
  receptions: { id: string; displayNumber: string }[]
  onChange: (draft: ProvisionalDraft) => void
  onPhoto: () => void
}

/** Les champs d'un colis sans fiche : réception si connue, code lisible, description, mesures, état, emplacement, motif, photos. */
export function ProvisionalForm({ draft, receptions, onChange, onPhoto }: ProvisionalFormProps) {
  const palette = usePalette()
  const set = <K extends keyof ProvisionalDraft>(key: K) => (value: ProvisionalDraft[K]) => onChange({ ...draft, [key]: value })

  return (
    <View style={styles.form}>
      <Text style={[type.label, { color: palette.text }]}>{t.reception}</Text>
      <View style={styles.row}>
        <Chip label={t.noReception} selected={draft.receptionId === null} onPress={() => set('receptionId')(null)} testID="provisional-reception-none" />
        {receptions.map((reception) => <Chip key={reception.id} label={reception.displayNumber} selected={draft.receptionId === reception.id} onPress={() => set('receptionId')(reception.id)} testID={`provisional-reception-${reception.displayNumber}`} />)}
      </View>
      <TextField label={t.externalCode} value={draft.externalCode} onChangeText={set('externalCode')} icon="barcode" testID="provisional-external" />
      <TextField label={t.description} value={draft.description} onChangeText={set('description')} testID="provisional-description" />
      <View style={styles.row}>
        <View style={styles.cell}><TextField label={t.weight} value={draft.weight} onChangeText={set('weight')} keyboardType="decimal-pad" testID="provisional-weight" /></View>
        <View style={styles.cell}><TextField label={t.length} value={draft.length} onChangeText={set('length')} keyboardType="decimal-pad" testID="provisional-length" /></View>
      </View>
      <View style={styles.row}>
        <View style={styles.cell}><TextField label={t.width} value={draft.width} onChangeText={set('width')} keyboardType="decimal-pad" testID="provisional-width" /></View>
        <View style={styles.cell}><TextField label={t.height} value={draft.height} onChangeText={set('height')} keyboardType="decimal-pad" testID="provisional-height" /></View>
      </View>
      <Segmented options={[{ value: 'intact', label: t.intact, testID: 'provisional-intact' }, { value: 'damaged', label: t.damaged, testID: 'provisional-damaged' }]} value={draft.condition} onChange={set('condition')} />
      <TextField label={t.location} value={draft.location} onChangeText={set('location')} icon="mapPin" testID="provisional-location" />
      <TextField label={t.reason} value={draft.reason} onChangeText={set('reason')} multiline maxLength={1000} testID="provisional-reason" />
      <PhotoPicker label={t.photos} photos={draft.photos.map((photo) => ({ key: photo.sha256 }))} max={5} onAdd={onPhoto}
        onRemove={(key) => set('photos')(draft.photos.filter((photo) => photo.sha256 !== key))} testID="provisional-photo" />
    </View>
  )
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  cell: { flex: 1, minWidth: 120 },
})
