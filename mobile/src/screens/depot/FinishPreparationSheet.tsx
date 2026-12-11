import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { DepotDock } from '@/depot/tours/preparationEnd'
import { fr } from '@/i18n/fr'
import { failureMessage } from '@/runtime/storageMessage'
import { ActionRow, Banner, Button, Chip, FormSheet, spacing, Text, type, usePalette } from '@/ui'

const t = fr.depotPreparation

interface FinishPreparationSheetProps {
  visible: boolean
  number: string
  docks: DepotDock[]
  /** Colis encore « à préparer » vus par l'agent : la fin reste permise, le reste est annoncé. */
  remaining: number
  /** Le quai déjà choisi (fin déjà faite ou en attente) : présélectionné pour en changer. */
  initialDockId?: string | null
  onConfirm: (dockId: string | null) => Promise<void>
  onClose: () => void
}

/** Terminer la préparation d'une tournée, au quai choisi (AppIndoor « Fin de préparation » puis quai). */
export function FinishPreparationSheet({ visible, number, docks, remaining, initialDockId = null, onConfirm, onClose }: FinishPreparationSheetProps) {
  const palette = usePalette()
  const [dockId, setDockId] = useState<string | null>(initialDockId)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function confirm() {
    setBusy(true)
    try {
      await onConfirm(dockId)
      onClose()
    } catch (failure) {
      setError(failureMessage(failure))
    } finally {
      setBusy(false)
    }
  }

  return (
    <FormSheet visible={visible} title={t.title(number)} onClose={onClose}>
      <Banner tone={remaining > 0 ? 'warning' : 'info'} message={remaining > 0 ? t.remaining(remaining) : t.allReady} testID="finish-remaining" />
      <View style={styles.block}>
        <Text style={[styles.label, { color: palette.text }]}>{t.dock}</Text>
        {docks.length === 0 ? <Text style={[styles.hint, { color: palette.muted }]} testID="finish-no-docks">{t.noDocks}</Text> : null}
        <View style={styles.row}>
          <Chip label={t.noDock} selected={dockId === null} onPress={() => setDockId(null)} testID="dock-none" />
          {docks.map((dock) => (
            <Chip key={dock.id} label={`${dock.code} · ${dock.name}`} selected={dock.id === dockId} onPress={() => setDockId(dock.id)} testID={`dock-${dock.code}`} />
          ))}
        </View>
      </View>
      {error ? <Banner tone="danger" message={error} testID="finish-error" /> : null}
      <ActionRow>
        <Button label={t.cancel} variant="secondary" onPress={onClose} />
        <Button label={t.confirm} icon="check" busy={busy} onPress={confirm} testID="finish-confirm" />
      </ActionRow>
    </FormSheet>
  )
}

const styles = StyleSheet.create({
  block: { gap: spacing.sm },
  label: { ...type.label },
  hint: { ...type.small },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
