import { useState } from 'react'

import { fr } from '@/i18n/fr'
import { ActionRow, Banner, Button, FormSheet, TextField } from '@/ui'


interface DepartSheetProps {
  visible: boolean
  /** Colis de la tournée pas encore chargés (en attente compris comme chargés). */
  missing: number
  onDepart: (partial: boolean, reason: string | null) => Promise<void>
  onCancel: () => void
}

/** Valider le chargement : départ complet, ou partiel avec un motif. */
export function DepartSheet({ visible, missing, onDepart, onCancel }: DepartSheetProps) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    const text = reason.trim() === '' ? null : reason.trim()
    if (missing > 0 && text === null) return setError(fr.driver.depart.reasonRequired)
    setBusy(true)
    try {
      await onDepart(missing > 0, text)
      setReason('')
      setError(null)
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet visible={visible} title={fr.driver.depart.title} onClose={onCancel}>
      {missing > 0 ? <Banner tone="warning" message={fr.driver.depart.missing(missing)} /> : null}
      {missing > 0 ? <TextField label={fr.driver.depart.reason} value={reason} onChangeText={setReason} multiline maxLength={500} testID="depart-reason" /> : null}
      {error ? <Banner tone="danger" message={error} testID="depart-error" /> : null}
      <ActionRow>
        <Button label={fr.driver.depart.cancel} variant="secondary" onPress={onCancel} />
        <Button label={fr.driver.depart.confirm} icon="truck" busy={busy} onPress={confirm} testID="depart-confirm" />
      </ActionRow>
    </FormSheet>
  )
}
