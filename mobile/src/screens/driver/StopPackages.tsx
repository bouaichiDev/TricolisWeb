import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import type { LineView } from '@/depot/tours/types'
import { isStranded } from '@/driver/tours/custody'
import { fr } from '@/i18n/fr'
import type { Referentials } from '@/offline/transport'
import { Button, PackageCard, Section, spacing, StageBadge, Text, type, usePalette } from '@/ui'

import { lineTone } from './lineTone'
import { ReportSheet } from './ReportSheet'

interface StopPackagesProps {
  lines: LineView[]
  reached: boolean
  codes: { loaded?: string; delivered?: string; outcomes?: string[] }
  referentials: Referentials | null
  label: (code: string) => string
  onDeliver: (line: LineView, status: string, reason: string | null) => Promise<void>
  /** Ce colis peut encore monter dans le camion, la tournée partie. */
  canReload: (line: LineView) => boolean
  onReload: () => void
}

/**
 * Les colis de l'arrêt : seul un colis dans le camion (chargé) se livre, d'un
 * geste, ou se signale (refusé, non livré) dans une feuille, avec le motif que le référentiel
 * exige. Une livraison saisie reste « en attente d'envoi ». Un colis que le serveur
 * ne voit pas dans le camion (chargement refusé, dépôt hors ligne) mène au chargement :
 * jamais d'impasse. Un colis resté chez le chauffeur précédent ne se livre pas.
 */
export function StopPackages({ lines, reached, codes, referentials, label, onDeliver, canReload, onReload }: StopPackagesProps) {
  const palette = usePalette()
  const [reporting, setReporting] = useState<LineView | null>(null)
  const others = (codes.outcomes ?? []).filter((code) => code !== codes.delivered)

  return (
    <Section title={fr.delivery.packages} count={lines.length}>
      {lines.map((line) => {
        const code = line.package.barcode ?? line.package.id
        const stranded = isStranded(line)
        const inTruck = line.shown === codes.loaded && line.local?.kind !== 'pending' && !stranded
        return (
          <PackageCard
            key={line.id}
            barcode={code}
            subtitle={line.order.customer.name}
            status={{ label: label(line.shown), tone: lineTone(line.shown, referentials) }}
            details={stranded ? [{ text: fr.driver.ui.custody.stranded, icon: 'alert', tone: 'warning', testID: `stranded-${code}` }] : []}
          >
            {line.local?.kind === 'pending' ? <StageBadge stage="device" label={fr.delivery.pending} testID={`line-pending-${code}`} /> : null}
            {line.local?.kind === 'rejected' || line.local?.kind === 'conflict' ? <Text style={[styles.refused, { color: palette.danger }]}>{fr.delivery.refused(line.local.message ?? '')}</Text> : null}
            {reached && canReload(line) ? (
              <View style={styles.reload} testID={`reload-${code}`}>
                <Text style={[styles.hint, { color: palette.warning }]}>{fr.reload.stopHint}</Text>
                <Button label={fr.reload.stopAction} icon="scan" size="sm" variant="secondary" inline onPress={onReload} testID={`reload-open-${code}`} />
              </View>
            ) : null}
            {reached && inTruck && codes.delivered ? (
              <View style={styles.actions}>
                <Button label={fr.delivery.deliver} icon="packageCheck" size="sm" inline onPress={() => { void onDeliver(line, codes.delivered!, null) }} testID={`deliver-${code}`} />
                <Button label={fr.delivery.report} icon="alert" size="sm" variant="tertiary" inline onPress={() => setReporting(line)} testID={`report-${code}`} />
              </View>
            ) : null}
          </PackageCard>
        )
      })}
      <ReportSheet
        line={reporting}
        outcomes={others}
        statuses={referentials?.statuses ?? []}
        label={label}
        onReport={(line, status, reason) => onDeliver(line, status, reason)}
        onClose={() => setReporting(null)}
      />
    </Section>
  )
}

const styles = StyleSheet.create({
  refused: { ...type.small },
  hint: { ...type.small },
  reload: { gap: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
