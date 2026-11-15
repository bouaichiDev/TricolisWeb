import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { useTransfers } from '@/depot/flows/useFlows'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { useReloadOnFocus } from '@/runtime/useReloadOnFocus'
import { ActionRow, Banner, Button, Card, EmptyState, FormSheet, ListRow, ListScreen, Segmented, spacing, Text, TextField, type, usePalette } from '@/ui'

import { ChoiceChip } from '../../driver/ChoiceChip'
import { useDepotAccess, useDepotChoice } from '../DepotPicker'

const t = fr.depotTransfers

/** Les transferts du dépôt : au départ (en préparer un, hors ligne) et à l'arrivée (constatés par leur réception). */
export function TransferListScreen({ onBack }: { onBack?: () => void }) {
  const router = useRouter()
  const { transfers } = useServices()
  const { runner } = useSync()
  const access = useDepotAccess()
  const palette = usePalette()
  const { depotId } = useDepotChoice()
  const { data, reload } = useTransfers(depotId)
  useReloadOnFocus(reload)
  const [tab, setTab] = useState<'out' | 'in'>('out')
  const [creating, setCreating] = useState(false)
  const [destination, setDestination] = useState<string | null>(null)
  const [transport, setTransport] = useState('')
  const shown = data.list.filter((transfer) => (tab === 'in' ? transfer.direction === 'in' : transfer.direction !== 'in'))
  const open = (id: string) => router.push(`/depot/transfers/${id}?depot=${depotId}`)

  async function create() {
    if (depotId === null || destination === null) return
    const id = await transfers.create(depotId, destination, transport)
    setCreating(false)
    setTransport('')
    runner.syncSoon()
    open(id)
  }

  return (
    <ListScreen
      title={t.title}
      onBack={onBack}
      data={shown}
      keyExtractor={(transfer) => transfer.id}
      header={(
        <View style={styles.header}>
          <Segmented variant="tabs" value={tab} onChange={setTab} options={[{ value: 'out', label: t.outgoing, testID: 'transfers-out' }, { value: 'in', label: t.incoming, testID: 'transfers-in' }]} />
          {access.transfers && tab === 'out' ? <Button label={t.create} icon="plus" onPress={() => setCreating(true)} testID="transfer-create" /> : null}
        </View>
      )}
      empty={<EmptyState icon="truck" title={t.empty} testID="transfers-empty" />}
      renderItem={(transfer) => (
        <Card flush>
          <ListRow
            icon="truck"
            iconTone={transfer.problem ? 'danger' : undefined}
            title={transfer.reference}
            subtitle={t.route(transfer.fromDepotName, transfer.toDepotName)}
            meta={[t.statuses[transfer.status], transfer.status === 'shipped' ? (transfer.received ? t.received : t.inTransit) : null,
              t.counts(transfer.lines.filter((line) => line.status !== 'planned').length, transfer.lines.length),
              // Dans la ligne, pas en badge : un badge large écrasait la référence et le trajet sur un écran étroit.
              transfer.waiting > 0 ? t.waiting(transfer.waiting) : null].filter(Boolean).join(' · ')}
            onPress={() => open(transfer.id)}
            testID={`transfer-${transfer.reference}`}
          />
        </Card>
      )}
    >
      <FormSheet visible={creating} title={t.createTitle} onClose={() => setCreating(false)}>
        <Text style={[type.label, { color: palette.muted }]}>{t.destination}</Text>
        {data.depots.length === 0 ? <Banner tone="warning" message={t.noDestination} /> : null}
        <View style={styles.chips}>
          {data.depots.map((depot) => <ChoiceChip key={depot.id} label={depot.name} selected={destination === depot.id} onPress={() => setDestination(depot.id)} testID={`transfer-to-${depot.name}`} />)}
        </View>
        <TextField label={t.transport} value={transport} onChangeText={setTransport} maxLength={128} testID="transfer-transport" />
        <ActionRow>
          <Button label={t.cancel} variant="secondary" onPress={() => setCreating(false)} />
          <Button label={t.save} disabled={destination === null} onPress={() => { void create() }} testID="transfer-save" />
        </ActionRow>
      </FormSheet>
    </ListScreen>
  )
}

const styles = StyleSheet.create({ header: { gap: spacing.sm }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } })
