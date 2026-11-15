import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, Card, ListRow, Section, spacing, Text, TextField, type, usePalette } from '@/ui'

const t = fr.depotAliases

interface PackageCodesSectionProps {
  depotId: string
  packageId: string
  barcode: string | null
  aliases: string[]
  /** Droit `package_barcodes.manage` : associer et retirer ; sans lui, la liste reste lisible. */
  canManage: boolean
  onChanged: () => Promise<void>
}

/** Les codes d'un colis : la référence Tricolis, puis les codes externes associés (et l'association d'un nouveau). */
export function PackageCodesSection({ depotId, packageId, barcode, aliases, canManage, onChanged }: PackageCodesSectionProps) {
  const { aliases: commands } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const [adding, setAdding] = useState(false)
  const [code, setCode] = useState('')
  const [removing, setRemoving] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function run(action: () => Promise<unknown>) {
    setError(null)
    try {
      await action()
      setAdding(false)
      setRemoving(null)
      setCode('')
      setReason('')
      runner.syncSoon()
      await onChanged()
    } catch (failure) {
      setError(failureMessage(failure))
    }
  }

  return (
    <Section title={t.section} count={aliases.length} testID="package-codes">
      <Text style={[type.small, { color: palette.muted }]}>{t.primary(barcode ?? packageId)}</Text>
      {aliases.length === 0 ? <Text style={[type.small, { color: palette.muted }]} testID="package-codes-none">{t.none}</Text> : (
        <Card flush>
          {aliases.map((alias) => (
            <ListRow key={alias} icon="barcode" title={alias} testID={`alias-${alias}`}
              trailing={canManage ? <Button label={t.remove} size="sm" variant="secondary" inline onPress={() => setRemoving(alias)} testID={`alias-remove-${alias}`} /> : null} />
          ))}
        </Card>
      )}
      {removing !== null ? (
        <View style={styles.form}>
          <TextField label={t.removeReason} value={reason} onChangeText={setReason} testID="alias-remove-reason" />
          <ActionRow>
            <Button label={t.cancel} variant="secondary" onPress={() => setRemoving(null)} />
            <Button label={t.removeConfirm} onPress={() => { void run(() => commands.deactivate(depotId, packageId, removing, reason)) }} testID="alias-remove-confirm" />
          </ActionRow>
        </View>
      ) : null}
      {canManage && !adding ? <Button label={t.add} icon="barcode" variant="secondary" onPress={() => setAdding(true)} testID="alias-add" /> : null}
      {adding ? (
        <View style={styles.form}>
          <TextField label={t.addLabel} value={code} onChangeText={setCode} autoFocus testID="alias-code" />
          <ActionRow>
            <Button label={t.cancel} variant="secondary" onPress={() => setAdding(false)} />
            <Button label={t.save} icon="check" onPress={() => { void run(() => commands.associate(depotId, packageId, code)) }} testID="alias-save" />
          </ActionRow>
        </View>
      ) : null}
      {error ? <Banner tone="danger" message={error} testID="alias-error" /> : null}
    </Section>
  )
}

const styles = StyleSheet.create({ form: { gap: spacing.sm } })
