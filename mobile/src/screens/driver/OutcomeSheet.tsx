import { useState } from 'react'

import type { ServiceView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Banner, Button, FormSheet, TextField } from '@/ui'


interface OutcomeSheetProps {
  service: ServiceView
  visible: boolean
  /** Les issues que le référentiel permet depuis l'état de la prestation. */
  offered: string[]
  referentials: Referentials | null
  label: (code: string) => string
  onClose: (status: string, reason: string | null) => Promise<void>
  onDismiss: () => void
}

/** L'issue d'une prestation, parmi celles du référentiel : la choisir l'écrit, avec le motif qu'elle exige. */
export function OutcomeSheet({ service, visible, offered, referentials, label, onClose, onDismiss }: OutcomeSheetProps) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const required = offered.length > 0 && offered.every((status) => referentials?.statuses.find((candidate) => candidate.source === 'order_service' && candidate.code === status)?.requiresReason)

  function dismiss() {
    setReason(''); setError(null)
    onDismiss()
  }

  async function close(status: string) {
    const entry = referentials?.statuses.find((candidate) => candidate.source === 'order_service' && candidate.code === status)
    if (entry?.requiresReason && reason.trim() === '') return setError(fr.delivery.reasonRequired(entry.label))
    await onClose(status, reason)
    dismiss()
  }

  return (
    <FormSheet visible={visible} title={fr.driver.ui.stop.outcomeTitle(service.name)} subtitle={fr.driver.ui.stop.outcomeHint} onClose={dismiss}>
      <TextField label={required ? fr.delivery.skipReason : fr.driver.ui.stop.reasonIfNeeded} value={reason} onChangeText={setReason} testID={`outcome-reason-${service.id}`} />
      {offered.map((status) => (
        <Button key={status} label={label(status)} variant="secondary" onPress={() => { void close(status) }} testID={`outcome-${service.id}-${status}`} />
      ))}
      {error ? <Banner tone="danger" message={error} /> : null}
      <Button label={fr.driver.ui.stop.cancel} variant="tertiary" onPress={dismiss} />
    </FormSheet>
  )
}
