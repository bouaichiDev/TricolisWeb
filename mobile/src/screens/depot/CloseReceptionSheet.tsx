import { useCallback, useState } from 'react'

import type { CloseJustification, Photo } from '@/depot/receptions/commands'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, FormSheet, SignaturePad, TextField } from '@/ui'

const t = fr.depotReception.close
const REASON_MIN = 3

interface CloseReceptionSheetProps {
  visible: boolean
  /** Colis sans constat (ni serveur ni en attente). */
  remaining: number
  /** Reçus mais pas rangés : pour information, la clôture n'exige pas le rangement. */
  unstored: number
  /** Droit `receptions.close_partial` : sans lui, seule la clôture complète s'offre. */
  canClosePartial: boolean
  onClose: (partial: boolean, justification?: CloseJustification) => Promise<void>
  onCancel: () => void
}

/**
 * Clôturer : complète quand tout est constaté ; sinon, la clôture partielle
 * est un choix explicite, jamais un défaut, motivé et signé par l'agent.
 */
export function CloseReceptionSheet({ visible, remaining, unstored, canClosePartial, onClose, onCancel }: CloseReceptionSheetProps) {
  const [reason, setReason] = useState('')
  const [signature, setSignature] = useState<Photo | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const clearSignature = useCallback(() => setSignature(undefined), [])
  const partial = remaining > 0

  function cancel() {
    setReason('')
    setSignature(undefined)
    setError(null)
    onCancel()
  }

  async function close() {
    if (partial && reason.trim().length < REASON_MIN) return setError(t.reasonRequired)
    if (partial && signature === undefined) return setError(t.signatureRequired)
    setBusy(true)
    try {
      await onClose(partial, partial && signature ? { reason: reason.trim(), signature } : undefined)
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet visible={visible} title={fr.receptions.close.title} onClose={cancel}>
      {partial ? <Banner tone="warning" message={fr.receptions.close.remaining(remaining)} testID="close-remaining" /> : null}
      {unstored > 0 ? <Banner tone="info" message={`${t.unstored(unstored)}. ${t.unstoredHint}`} testID="close-unstored" /> : null}
      {partial && !canClosePartial ? <Banner tone="danger" message={t.notAllowed} testID="close-partial-forbidden" /> : null}
      {partial && canClosePartial ? (
        <>
          <TextField label={t.reason} value={reason} onChangeText={setReason} multiline maxLength={500} testID="close-partial-reason" />
          <SignaturePad onSigned={setSignature} onCleared={clearSignature} kept={signature !== undefined} />
        </>
      ) : null}
      {error ? <Banner tone="danger" message={error} testID="close-error" /> : null}
      <ActionRow>
        <Button label={fr.receptions.check.cancel} variant="secondary" onPress={cancel} />
        {!partial ? <Button label={fr.receptions.close.full} icon="check" busy={busy} onPress={() => { void close() }} testID="close-full" /> : null}
        {partial && canClosePartial ? <Button label={fr.receptions.close.partial} variant="danger" busy={busy} onPress={() => { void close() }} testID="close-partial" /> : null}
      </ActionRow>
    </FormSheet>
  )
}
