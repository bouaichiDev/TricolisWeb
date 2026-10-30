import { useRouter } from 'expo-router'
import { useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'

import { statusLabel, useReceptionList, useReferentials } from '@/depot/receptions/useReceptions'
import { fr } from '@/i18n/fr'
import { useSession } from '@/runtime/AppProvider'
import { Button, radius, Screen, spacing, TextField, usePalette } from '@/ui'

/** Les réceptions du dépôt, lues sur l'appareil : recherche par numéro ou client. */
export function ReceptionListScreen() {
  const { state } = useSession()
  const router = useRouter()
  const palette = usePalette()
  const referentials = useReferentials()
  const depots = state.status === 'signedIn' ? state.profile.depots : []
  const [depotId, setDepotId] = useState<string | null>(depots[0]?.id ?? null)
  const [search, setSearch] = useState('')
  const { data: receptions, loading } = useReceptionList(depotId, search)

  return (
    <Screen title={fr.receptions.title} subtitle={depots.find((depot) => depot.id === depotId)?.name ?? null}>
      {depots.length > 1 ? (
        <View style={styles.depots}>
          {depots.map((depot) => (
            <Button key={depot.id} label={depot.code ?? depot.name} variant={depot.id === depotId ? 'primary' : 'secondary'} onPress={() => setDepotId(depot.id)} />
          ))}
        </View>
      ) : null}
      <TextField label={fr.receptions.search} value={search} onChangeText={setSearch} autoCorrect={false} testID="reception-search" />
      {!loading && receptions.length === 0 ? <Text style={{ color: palette.muted }}>{fr.receptions.empty}</Text> : null}
      {receptions.map((reception) => (
        <Pressable
          key={reception.id}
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
      ))}
    </Screen>
  )
}

const styles = StyleSheet.create({
  depots: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  item: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  number: { fontWeight: '700' },
})
