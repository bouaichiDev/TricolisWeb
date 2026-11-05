import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { statusLabel, useReceptionList, useReferentials } from '@/depot/receptions/useReceptions'
import { fr } from '@/i18n/fr'
import { Card, EmptyState, ListScreen, LoadingSkeleton, ProgressIndicator, Screen, spacing, StageBadge, StatusBadge, Text, TextField, type, usePalette } from '@/ui'

import { DepotPicker, useDepotAccess, useDepotChoice } from './DepotPicker'

const { depot: text } = fr

/** Les réceptions du dépôt, lues sur l'appareil : recherche par numéro ou client. */
export function ReceptionListScreen() {
  const router = useRouter()
  const palette = usePalette()
  const referentials = useReferentials()
  const access = useDepotAccess()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const [search, setSearch] = useState('')
  const { data: receptions, loading } = useReceptionList(access.receptions ? depotId : null, search)

  if (!access.receptions) return <Screen title={fr.receptions.title} brand><EmptyState icon="lock" title={text.noAccess.receptions} message={text.noAccess.message} testID="receptions-no-access" /></Screen>

  return (
    <ListScreen
      title={fr.receptions.title}
      subtitle={depot?.name ?? null}
      brand
      header={(
        <>
          <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
          <TextField label={fr.receptions.search} icon="search" value={search} onChangeText={setSearch} autoCorrect={false} testID="reception-search" />
          {loading ? <LoadingSkeleton variant="card" rows={3} /> : null}
        </>
      )}
      empty={loading ? null : <EmptyState icon="inbox" title={fr.receptions.empty} testID="receptions-empty" />}
      data={receptions}
      keyExtractor={(reception) => reception.id}
      renderItem={(reception) => {
        const { progress } = reception
        return (
          <Card onPress={() => router.push(`/depot/receptions/${reception.id}`)} tone={progress.conflicts > 0 ? 'warning' : 'neutral'} testID={`reception-${reception.displayNumber}`}>
            <View style={styles.head}>
              <Text style={[styles.number, { color: palette.text }]}>{reception.displayNumber}</Text>
              <StatusBadge label={statusLabel(referentials, 'reception', reception.status)} />
            </View>
            {reception.customer.name ? <Text style={[styles.customer, { color: palette.muted }]}>{reception.customer.name}</Text> : null}
            <ProgressIndicator value={progress.received + progress.missing} total={progress.total} label={text.reception.progress} />
            {progress.waiting > 0 ? <StageBadge stage="device" label={fr.receptions.waiting(progress.waiting)} /> : null}
            {progress.conflicts > 0 ? <StatusBadge tone="warning" icon="alert" label={fr.receptions.conflicts(progress.conflicts)} /> : null}
          </Card>
        )
      }}
    />
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  number: { ...type.heading, flex: 1 },
  customer: { ...type.small },
})
