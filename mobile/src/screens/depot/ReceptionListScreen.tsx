import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, Text } from 'react-native'

import { statusLabel, useReceptionList, useReferentials } from '@/depot/receptions/useReceptions'
import { fr } from '@/i18n/fr'
import { ListScreen, radius, spacing, TextField, usePalette } from '@/ui'

import { DepotPicker, useDepotChoice } from './DepotPicker'

/** Les réceptions du dépôt, lues sur l'appareil : recherche par numéro ou client. */
export function ReceptionListScreen() {
  const router = useRouter()
  const palette = usePalette()
  const referentials = useReferentials()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const [search, setSearch] = useState('')
  const { data: receptions, loading } = useReceptionList(depotId, search)

  return (
    <ListScreen
      title={fr.receptions.title}
      subtitle={depot?.name ?? null}
      header={(
        <>
          <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
          <TextField label={fr.receptions.search} value={search} onChangeText={setSearch} autoCorrect={false} testID="reception-search" />
          {!loading && receptions.length === 0 ? <Text style={{ color: palette.muted }}>{fr.receptions.empty}</Text> : null}
        </>
      )}
      data={receptions}
      keyExtractor={(reception) => reception.id}
      renderItem={(reception) => (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/depot/receptions/${reception.id}`)}
          style={[styles.item, { backgroundColor: palette.surface, borderColor: palette.border }]}
          testID={`reception-${reception.displayNumber}`}
        >
          <Text style={[styles.number, { color: palette.text }]}>{reception.displayNumber}</Text>
          <Text style={{ color: palette.muted }}>{`${reception.customer.name ?? ''} · ${statusLabel(referentials, 'reception', reception.status)}`}</Text>
          <Text style={{ color: palette.text }}>{fr.receptions.progress(reception.progress.received + reception.progress.missing, reception.progress.total)}</Text>
          {reception.progress.waiting > 0 ? <Text style={{ color: palette.warning }}>{fr.receptions.waiting(reception.progress.waiting)}</Text> : null}
          {reception.progress.conflicts > 0 ? <Text style={{ color: palette.warning }}>{fr.receptions.conflicts(reception.progress.conflicts)}</Text> : null}
        </Pressable>
      )}
    />
  )
}

const styles = StyleSheet.create({
  item: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  number: { fontWeight: '700' },
})
