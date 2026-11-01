import { Text, View } from 'react-native'

import type { AnomalyType, CompletionSummary } from '@/driver/completion/types'
import { fr } from '@/i18n/fr'
import { Banner, spacing, usePalette } from '@/ui'

const ANOMALIES: AnomalyType[] = ['on_truck', 'refused', 'return_not_submitted', 'open_services', 'open_activities', 'missing']

/** Le récapitulatif : ce qui bloque et pourquoi, les colis par issue, les anomalies, ce qui attend l'envoi. */
export function CompletionSummaryList({ summary, label }: { summary: CompletionSummary; label: (code: string) => string }) {
  const palette = usePalette()
  const anomalies = ANOMALIES.flatMap((type) => {
    const names = summary.anomalies[type]
    return names ? [{ type, names }] : []
  })

  return (
    <View style={{ gap: spacing.sm }}>
      {summary.blocking.map((reason) => <Banner key={reason} tone="danger" message={fr.completion.blocking[reason]} testID={`complete-blocking-${reason}`} />)}
      {summary.openStops.map((stop) => (
        <Text key={stop.id} style={{ color: palette.text }} testID={`complete-stop-${stop.sequence}`}>{fr.completion.stop(stop.sequence, stop.name)}</Text>
      ))}
      <Text accessibilityRole="header" style={{ color: palette.text, fontWeight: '700' }}>{fr.completion.outcomes}</Text>
      {summary.outcomes.map(({ code, count }) => (
        <Text key={code} style={{ color: palette.text }} testID={`complete-count-${code}`}>{fr.completion.outcome(label(code), count)}</Text>
      ))}
      <Text accessibilityRole="header" style={{ color: palette.text, fontWeight: '700' }}>{fr.completion.anomaliesTitle}</Text>
      {anomalies.length === 0 ? <Text style={{ color: palette.muted }} testID="complete-no-anomaly">{fr.completion.noAnomaly}</Text> : null}
      {anomalies.map(({ type, names }) => (
        <View key={type} testID={`complete-anomaly-${type}`}>
          <Text style={{ color: palette.warning }}>{fr.completion.anomaly[type](names)}</Text>
        </View>
      ))}
      {summary.returnStep !== 'open' ? <Text style={{ color: palette.text }} testID="complete-return-step">{fr.returns.step[summary.returnStep]}</Text> : null}
      {summary.pendingOperations > 0 ? <Text style={{ color: palette.muted }} testID="complete-pending-operations">{fr.completion.pendingOperations(summary.pendingOperations)}</Text> : null}
    </View>
  )
}
