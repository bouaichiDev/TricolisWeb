import { StyleSheet, View } from 'react-native'

import { fr } from '@/i18n/fr'
import { family, Section, spacing, StageBadge, StatusBadge, Text, type, usePalette } from '@/ui'

export interface RecentScan {
  key: string
  code: string
  /** Ce que le scan a signalé, sans rien écrire. */
  note?: string
  /** Le colis dont le chargement a été écrit : son état se relit, il n'est pas figé à l'instant du scan. */
  lineId?: string
}

export const RECENT_LIMIT = 5

interface RecentScansProps {
  scans: readonly RecentScan[]
  /** Où en est le geste écrit : en attente, reçu, ou refusé. */
  stageOf: (lineId: string) => 'device' | 'server' | 'refused'
}

/** Les derniers scans de cet écran, en mémoire : ce qui attend l'envoi ne se confond ni avec ce que le serveur a reçu ni avec un refus. */
export function RecentScans({ scans, stageOf }: RecentScansProps) {
  const palette = usePalette()
  if (scans.length === 0) return null

  return (
    <Section title={fr.driver.ui.load.recent} testID="recent-scans">
      {scans.map((scan) => {
        const stage = scan.lineId === undefined ? null : stageOf(scan.lineId)
        return (
          <View key={scan.key} style={styles.row}>
            <Text style={[styles.code, { color: palette.text }]}>{scan.code}</Text>
            {stage === 'device' || stage === 'server' ? <StageBadge stage={stage} /> : null}
            {stage === 'refused' ? <StatusBadge label={fr.driver.ui.load.refused} tone="danger" icon="closeCircle" /> : null}
            {scan.note ? <Text style={[styles.note, { color: palette.muted }]}>{scan.note}</Text> : null}
          </View>
        )
      })}
    </Section>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  code: { ...type.small, fontFamily: family.condensedSemibold, fontVariant: ['tabular-nums'] },
  note: { ...type.caption, flexShrink: 1 },
})
