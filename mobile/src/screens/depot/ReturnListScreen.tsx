import { useRouter } from 'expo-router'
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native'

import { useDepotReturnList } from '@/depot/returns/useDepotReturns'
import { formatPlainDate } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Banner, radius, Screen, spacing, usePalette } from '@/ui'

import { DepotPicker, useDepotChoice } from './DepotPicker'

const t = fr.depotReturns
const day = (date: string | null) => (date ? formatPlainDate(date) : null)

/**
 * Les retours de tournée du dépôt à rapprocher, lus sur l'appareil : le
 * chauffeur, où en est son déchargement, et les colis déchargés, confirmés,
 * attendus. Un retour clôturé en sort quand le serveur ne le sert plus ; jusque-là
 * il le dit, colis manquants compris.
 */
export function ReturnListScreen() {
  const router = useRouter()
  const palette = usePalette()
  const { depots, depotId, setDepotId, depot } = useDepotChoice()
  const { returns, loading, error } = useDepotReturnList(depotId)

  return (
    <Screen title={t.title} subtitle={depot?.name ?? null}>
      <DepotPicker depots={depots} depotId={depotId} onChange={setDepotId} />
      {loading ? <ActivityIndicator accessibilityLabel={t.loading} testID="returns-loading" /> : null}
      {error !== null ? <Banner tone="danger" message={t.readFailed(error)} testID="returns-error" /> : null}
      {!loading && error === null && returns.length === 0 ? <Text style={{ color: palette.muted }} testID="returns-empty">{t.empty}</Text> : null}
      {returns.map((entry) => {
        const driver = entry.submittedAt !== null ? t.driver.declared : t.driver.inProgress
        const counts = t.counts(entry.progress.unloaded, entry.progress.confirmed, entry.progress.expected)
        return (
          <Pressable
            key={entry.id}
            accessibilityRole="button"
            accessibilityLabel={`${entry.tourNumber}, ${entry.driverName ?? ''}, ${driver}, ${counts}`}
            onPress={() => router.push(`/depot/returns/${entry.id}`)}
            style={[styles.item, { backgroundColor: palette.surface, borderColor: palette.border }]}
            testID={`return-${entry.tourNumber}`}
          >
            <Text style={[styles.number, { color: palette.text }]}>{entry.tourNumber}</Text>
            {day(entry.tourDate) ? <Text style={{ color: palette.muted }}>{day(entry.tourDate)}</Text> : null}
            <Text style={{ color: palette.text }}>{t.resources(entry.driverName, entry.vehicle)}</Text>
            <Text style={{ color: entry.submittedAt !== null ? palette.success : palette.warning }}>{driver}</Text>
            <Text style={{ color: palette.text }}>{counts}</Text>
            {entry.progress.waiting > 0 ? <Text style={{ color: palette.warning }}>{t.waiting(entry.progress.waiting)}</Text> : null}
            {entry.progress.discrepancies > 0 ? <Text style={{ color: palette.warning }}>{t.discrepancies(entry.progress.discrepancies)}</Text> : null}
            {entry.step !== 'open' ? <Text style={{ color: entry.step === 'closed' && !entry.closedWithMissing ? palette.success : palette.warning }}>{entry.closedWithMissing ? t.step.closedWithMissing : t.step[entry.step]}</Text> : null}
          </Pressable>
        )
      })}
    </Screen>
  )
}

const styles = StyleSheet.create({
  item: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  number: { fontWeight: '700' },
})
