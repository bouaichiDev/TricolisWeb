import { useState } from 'react'

import type { LocationInput, LocationView } from '@/depot/locations/repository'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, FormSheet, Segmented, TextField } from '@/ui'

const t = fr.depotLocations.form
const STATUSES = ['active', 'temporary', 'inactive', 'blocked'] as const

interface LocationFormSheetProps {
  visible: boolean
  /** Absent : création ; présent : modification de cet emplacement. */
  location: LocationView | null
  onSave: (input: LocationInput) => Promise<void>
  onClose: () => void
}

/** Créer ou modifier un emplacement : les champs du modèle existant (code, code-barres, zone, allée, rack, niveau, statut). */
export function LocationFormSheet({ visible, location, onSave, onClose }: LocationFormSheetProps) {
  const [input, setInput] = useState<LocationInput>({
    code: location?.code ?? '', barcode: location?.barcode ?? '', zone: location?.zone ?? '',
    aisle: (location?.aisle as string | null) ?? '', rack: (location?.rack as string | null) ?? '', level: (location?.level as string | null) ?? '',
    status: location?.status ?? 'active',
  })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const set = (key: keyof LocationInput) => (value: string) => setInput((current) => ({ ...current, [key]: value }))

  async function save() {
    setBusy(true)
    try {
      await onSave(input)
      onClose()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet visible={visible} title={location ? t.editTitle(location.code) : t.createTitle} onClose={onClose}>
      <TextField label={t.code} value={input.code} onChangeText={set('code')} autoCapitalize="characters" testID="location-code" />
      <TextField label={t.barcode} value={input.barcode ?? ''} onChangeText={set('barcode')} testID="location-barcode" />
      <TextField label={t.zone} value={input.zone ?? ''} onChangeText={set('zone')} testID="location-zone" />
      <TextField label={t.aisle} value={input.aisle ?? ''} onChangeText={set('aisle')} testID="location-aisle" />
      <TextField label={t.rack} value={input.rack ?? ''} onChangeText={set('rack')} testID="location-rack" />
      <TextField label={t.level} value={input.level ?? ''} onChangeText={set('level')} testID="location-level" />
      {location ? (
        <Segmented options={STATUSES.map((value) => ({ value, label: t.statuses[value], testID: `location-status-${value}` }))} value={(input.status ?? 'active') as (typeof STATUSES)[number]} onChange={set('status')} />
      ) : null}
      {error ? <Banner tone="danger" message={error} testID="location-error" /> : null}
      <ActionRow>
        <Button label={t.cancel} variant="secondary" onPress={onClose} />
        <Button label={t.save} icon="check" busy={busy} onPress={save} testID="location-save" />
      </ActionRow>
    </FormSheet>
  )
}
