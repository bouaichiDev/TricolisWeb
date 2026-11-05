import { StyleSheet, View } from 'react-native'

import { anomalyTarget, type ClosureTarget, closureStats } from '@/driver/completion/closure'
import type { AnomalyType, CompletionSummary } from '@/driver/completion/types'
import type { StopView } from '@/driver/delivery/types'
import { fr } from '@/i18n/fr'
import { Banner, Card, family, ListRow, radius, Section, spacing, StatusBadge, Text, type, usePalette } from '@/ui'

import { StatRow, StatTile } from './StatTile'

const ANOMALIES: AnomalyType[] = ['on_truck', 'refused', 'return_not_submitted', 'open_services', 'open_activities', 'missing']
const text = fr.driver.ui.closure

interface CompletionSummaryListProps {
  summary: CompletionSummary
  stops: readonly StopView[]
  label: (code: string) => string
  onOpenStop: (id: string) => void
  onGoTo: (target: ClosureTarget) => void
}

/** La synthèse : ce qui bloque et pourquoi, les chiffres de la tournée, les colis par issue, ce qui reste à régler, et chaque ligne mène à l'écran qui le règle. */
export function CompletionSummaryList({ summary, stops, label, onOpenStop, onGoTo }: CompletionSummaryListProps) {
  const palette = usePalette()
  const stats = closureStats(summary, stops)
  const anomalies = ANOMALIES.flatMap((type) => {
    const names = summary.anomalies[type]
    return names ? [{ type, names, target: anomalyTarget(type) }] : []
  })

  return (
    <View style={styles.root}>
      {summary.blocking.map((reason) => <Banner key={reason} tone="danger" message={fr.completion.blocking[reason]} testID={`complete-blocking-${reason}`} />)}
      {summary.openStops.length > 0 ? (
        <Card flush>
          {summary.openStops.map((stop) => (
            <ListRow key={stop.id} icon="mapPin" iconTone="danger" title={fr.completion.stop(stop.sequence, stop.name)} onPress={() => onOpenStop(stop.id)} testID={`complete-stop-${stop.sequence}`} />
          ))}
        </Card>
      ) : null}
      <StatRow>
        {stops.length > 0 ? <StatTile label={text.stopsDone} value={stats.stopsDone} icon="mapPin" testID="closure-stops-done" /> : null}
        {stops.length > 0 ? <StatTile label={text.stopsOpen} value={stats.stopsOpen} icon="mapPin" tone={stats.stopsOpen > 0 ? 'danger' : 'neutral'} testID="closure-stops-open" /> : null}
        {stats.servicesDone + stats.servicesOpen > 0 ? <StatTile label={text.servicesDone} value={stats.servicesDone} icon="clipboard" testID="closure-services-done" /> : null}
        {stats.servicesDone + stats.servicesOpen > 0 ? <StatTile label={text.servicesOpen} value={stats.servicesOpen} icon="clipboard" tone={stats.servicesOpen > 0 ? 'warning' : 'neutral'} testID="closure-services-open" /> : null}
        <StatTile label={text.onTruck} value={stats.onTruck} icon="truck" tone={stats.onTruck > 0 ? 'warning' : 'neutral'} testID="closure-on-truck" />
      </StatRow>
      <Section title={fr.completion.outcomes}>
        <View style={styles.pills}>
          {summary.outcomes.map(({ code, count }) => (
            <View key={code} style={[styles.pill, { backgroundColor: palette.surfaceAlt }]} testID={`complete-count-${code}`}>
              <Text style={[styles.pillText, { color: palette.text }]}>{fr.completion.outcome(label(code), count)}</Text>
            </View>
          ))}
        </View>
      </Section>
      <Section title={fr.completion.anomaliesTitle} count={anomalies.length > 0 ? anomalies.length : undefined}>
        {anomalies.length === 0 ? <StatusBadge label={fr.completion.noAnomaly} tone="neutral" icon="check" testID="complete-no-anomaly" /> : (
          <Card flush>
            {anomalies.map(({ type, names, target }) => (
              <ListRow
                key={type}
                icon="alert"
                iconTone="warning"
                title={fr.completion.anomaly[type](names)}
                onPress={target === null ? undefined : () => onGoTo(target)}
                testID={`complete-anomaly-${type}`}
              />
            ))}
          </Card>
        )}
      </Section>
      {summary.returnStep !== 'open' ? <Text style={[styles.note, { color: palette.text }]} testID="complete-return-step">{fr.returns.step[summary.returnStep]}</Text> : null}
      {summary.pendingOperations > 0 ? <Text style={[styles.note, { color: palette.warning }]} testID="complete-pending-operations">{fr.completion.pendingOperations(summary.pendingOperations)}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  pill: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  pillText: { ...type.small, fontFamily: family.semibold },
  note: { ...type.small },
})
