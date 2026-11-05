import { useState } from 'react'

import { fr } from '@/i18n/fr'
import { ActionRow, Button, FormSheet, TextField } from '@/ui'


interface SkipSheetProps {
  visible: boolean
  onSkip: (reason: string) => Promise<void>
  onClose: () => void
}

/** Passer un arrêt : motif obligatoire, sans lui le bouton reste inactif. */
export function SkipSheet({ visible, onSkip, onClose }: SkipSheetProps) {
  const [reason, setReason] = useState('')

  async function confirm() {
    await onSkip(reason)
    setReason('')
  }

  return (
    <FormSheet visible={visible} title={fr.driver.ui.stop.skipTitle} subtitle={fr.driver.ui.stop.skipHint} onClose={onClose}>
      <TextField label={fr.delivery.skipReason} value={reason} onChangeText={setReason} testID="stop-skip-reason" />
      <ActionRow>
        <Button label={fr.driver.ui.stop.cancel} variant="secondary" onPress={onClose} />
        <Button label={fr.delivery.skipConfirm} disabled={reason.trim() === ''} onPress={() => { void confirm() }} testID="stop-skip-confirm" />
      </ActionRow>
    </FormSheet>
  )
}
