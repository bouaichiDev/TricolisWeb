import { useState } from 'react'

import type { LineView } from '@/depot/tours/types'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Banner, Button, FormSheet, TextField } from '@/ui'


interface ReportSheetProps {
  line: LineView | null
  /** Les issues autres que « livré » (`settings.delivery.outcomes`). */
  outcomes: string[]
  statuses: Referentials['statuses']
  label: (code: string) => string
  onReport: (line: LineView, status: string, reason: string) => Promise<void>
  onClose: () => void
}

/** Signaler un colis : refusé, non livré. Choisir un état l'écrit, avec le motif que le référentiel exige. */
export function ReportSheet({ line, outcomes, statuses, label, onReport, onClose }: ReportSheetProps) {
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const code = line?.package.barcode ?? line?.package.id ?? ''
  const required = outcomes.length > 0 && outcomes.every((status) => statuses.find((candidate) => candidate.source === 'order_service_package' && candidate.code === status)?.requiresReason)

  function close() {
    setReason(''); setError(null)
    onClose()
  }

  async function report(status: string) {
    const entry = statuses.find((candidate) => candidate.source === 'order_service_package' && candidate.code === status)
    if (entry?.requiresReason && reason.trim() === '') return setError(fr.delivery.reasonRequired(entry.label))
    await onReport(line!, status, reason)
    close()
  }

  return (
    <FormSheet visible={line !== null} title={fr.driver.ui.stop.reportTitle(code)} subtitle={fr.driver.ui.stop.reportHint} onClose={close}>
      <TextField label={required ? fr.delivery.skipReason : fr.driver.ui.stop.reasonIfNeeded} value={reason} onChangeText={setReason} testID={`report-reason-${code}`} />
      {outcomes.map((status) => (
        <Button key={status} label={label(status)} variant="secondary" onPress={() => { void report(status) }} testID={`report-${code}-${status}`} />
      ))}
      {error ? <Banner tone="danger" message={error} /> : null}
      <Button label={fr.driver.ui.stop.cancel} variant="tertiary" onPress={close} />
    </FormSheet>
  )
}
