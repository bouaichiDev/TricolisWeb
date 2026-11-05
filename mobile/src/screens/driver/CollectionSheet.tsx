import { useState } from 'react'
import { StyleSheet } from 'react-native'

import { type CollectionView, formatMoney, parseAmount } from '@/driver/delivery/collection'
import type { DraftTarget } from '@/driver/resume/drafts'
import { useFormDraft } from '@/driver/resume/useFormDraft'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, FormSheet, Segmented, Text, TextField, type, usePalette } from '@/ui'

const t = fr.stopUi.collection

export interface CollectionInput {
  amount: number
  method: string
  reference: string | null
}

interface CollectionDraft {
  amount: string
  method: string | null
  reference: string
}

const BLANK = (): CollectionDraft => ({ amount: '', method: null, reference: '' })

interface CollectionSheetProps {
  service: { id: string; name: string | null } | null
  collection: CollectionView | null
  target: DraftTarget
  methods: { code: string; label: string }[]
  onSave: (input: CollectionInput) => Promise<void>
  onClose: () => void
}

/**
 * Déclarer un encaissement : le montant reçu, le moyen configuré, la référence (numéro de chèque, ticket du terminal). Jamais plus que ce qui reste ; la déclaration
 * part au serveur et reste « à valider » jusqu'au back-office.
 */
export function CollectionSheet({ service, collection, target, methods, onSave, onClose }: CollectionSheetProps) {
  const palette = usePalette()
  const draft = useFormDraft<CollectionDraft>('collection', service === null ? null : target, BLANK)
  const { amount, method, reference } = draft.value
  const set = <K extends keyof CollectionDraft>(key: K, value: CollectionDraft[K]) => draft.update((current) => ({ ...current, [key]: value }))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const chosen = method ?? methods[0]?.code ?? null
  const remaining = collection?.remainingHere ?? 0

  function close() {
    void draft.discard()
    setError(null)
    onClose()
  }

  async function save() {
    const value = parseAmount(amount)
    if (value === null) return setError(t.amountInvalid)
    if (Math.round(value * 100) > Math.round(remaining * 100)) return setError(t.tooMuch(formatMoney(remaining, collection?.currency ?? '')))
    if (chosen === null) return setError(t.noMethod)
    setBusy(true)
    try {
      await onSave({ amount: value, method: chosen, reference: reference.trim() === '' ? null : reference.trim() })
      await draft.discard()
      setError(null)
      onClose()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet visible={service !== null} title={t.title} subtitle={service?.name && service.name !== t.title ? service.name : null} onClose={close}>
      {collection ? <Text style={[type.body, { color: palette.text }]}>{t.left(formatMoney(remaining, collection.currency))}</Text> : null}
      <TextField label={t.amount(collection?.currency ?? '')} value={amount} onChangeText={(value) => set('amount', value)} keyboardType="decimal-pad" testID="collection-amount" />
      {methods.length > 0 && methods.length <= 4 ? (
        <Segmented options={methods.map((entry) => ({ value: entry.code, label: entry.label, testID: `collection-method-${entry.code}` }))} value={chosen} onChange={(value) => set('method', value)} />
      ) : null}
      <TextField label={t.referenceField} value={reference} onChangeText={(value) => set('reference', value)} autoCorrect={false} maxLength={128} testID="collection-reference" />
      <Text style={[type.small, styles.note, { color: palette.muted }]}>{t.provisional}</Text>
      {error ? <Banner tone="danger" message={error} testID="collection-error" /> : null}
      <ActionRow>
        <Button label={fr.ui.cancel} variant="secondary" onPress={close} />
        <Button label={t.save} icon="check" busy={busy} onPress={() => { void save() }} testID="collection-save" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  note: { fontStyle: 'normal' },
})
