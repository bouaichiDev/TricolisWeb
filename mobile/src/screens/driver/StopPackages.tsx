import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import type { LineView } from '@/depot/tours/types'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Banner, Button, radius, spacing, TextField, usePalette } from '@/ui'

interface StopPackagesProps {
  lines: LineView[]
  reached: boolean
  codes: { loaded?: string; delivered?: string; outcomes?: string[] }
  statuses: Referentials['statuses']
  label: (code: string) => string
  onDeliver: (line: LineView, status: string, reason: string | null) => Promise<void>
  /** Ce colis peut encore monter dans le camion, la tournée partie. */
  canReload: (line: LineView) => boolean
  onReload: () => void
}

/**
 * Les colis de l'arrêt : seul un colis dans le camion (chargé) se livre, d'un
 * geste, ou se signale (refusé, non livré) avec le motif que le référentiel
 * exige. Une livraison saisie reste « en attente d'envoi ». Un colis que le serveur
 * ne voit pas dans le camion (chargement refusé, dépôt hors ligne) mène au chargement :
 * jamais d'impasse.
 */
export function StopPackages({ lines, reached, codes, statuses, label, onDeliver, canReload, onReload }: StopPackagesProps) {
  const palette = usePalette()
  const [reporting, setReporting] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const others = (codes.outcomes ?? []).filter((code) => code !== codes.delivered)

  async function report(line: LineView, status: string) {
    const entry = statuses.find((candidate) => candidate.source === 'order_service_package' && candidate.code === status)
    if (entry?.requiresReason && reason.trim() === '') return setError(fr.delivery.reasonRequired(entry.label))
    await onDeliver(line, status, reason)
    setReporting(null)
    setReason('')
    setError(null)
  }

  return (
    <View style={styles.list}>
      <Text style={[styles.heading, { color: palette.text }]}>{fr.delivery.packages}</Text>
      {lines.map((line) => {
        const code = line.package.barcode ?? line.package.id
        const inTruck = line.shown === codes.loaded && line.local?.kind !== 'pending'
        return (
          <View key={line.id} style={[styles.row, { borderColor: palette.border, backgroundColor: palette.surface }]}>
            <Text style={{ color: palette.text, fontWeight: '600' }}>{code}</Text>
            <Text style={{ color: palette.muted }}>{label(line.shown)}</Text>
            {line.local?.kind === 'pending' ? <Text style={{ color: palette.warning }} testID={`line-pending-${code}`}>{fr.delivery.pending}</Text> : null}
            {line.local?.kind === 'rejected' || line.local?.kind === 'conflict' ? <Text style={{ color: palette.danger }}>{fr.delivery.refused(line.local.message ?? '')}</Text> : null}
            {reached && canReload(line) ? (
              <View style={styles.actions} testID={`reload-${code}`}>
                <Text style={{ color: palette.warning }}>{fr.reload.stopHint}</Text>
                <Button label={fr.reload.stopAction} variant="secondary" onPress={onReload} testID={`reload-open-${code}`} />
              </View>
            ) : null}
            {reached && inTruck && codes.delivered ? (
              <View style={styles.actions}>
                <Button label={fr.delivery.deliver} onPress={() => { void onDeliver(line, codes.delivered!, null) }} testID={`deliver-${code}`} />
                <Button label={fr.delivery.report} variant="secondary" onPress={() => setReporting(reporting === line.id ? null : line.id)} testID={`report-${code}`} />
              </View>
            ) : null}
            {reporting === line.id ? (
              <View style={styles.actions}>
                <TextField label={fr.delivery.skipReason} value={reason} onChangeText={setReason} testID={`report-reason-${code}`} />
                {others.map((status) => (
                  <Button key={status} label={label(status)} variant="secondary" onPress={() => { void report(line, status) }} testID={`report-${code}-${status}`} />
                ))}
                {error ? <Banner tone="danger" message={error} /> : null}
              </View>
            ) : null}
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  list: { gap: spacing.sm },
  heading: { fontWeight: '700' },
  row: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
  actions: { gap: spacing.sm },
})
