import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import type { RestitutionLine } from '@/driver/restitution/types'
import { useRestitutions } from '@/driver/restitution/useRestitutions'
import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, type DetailLine, PackageCard, ScanFeedback, spacing, StageBadge, Text, type, usePalette } from '@/ui'

import { ConditionSheet } from './ConditionSheet'
import { ScanBar } from './ScanBar'

const SOURCE = 'order_service_package'
const { restitution: text } = fr

/**
 * Les colis restés dans le camion du chauffeur alors que leur tournée lui a échappé. Seul geste
 * possible, les rendre au dépôt (scan ou choix, état, motif, photos) : ni accès à la tournée, ni livraison.
 * « En attente d'envoi » jusqu'à l'accusé ; un conflit ou un refus se lit ici et dans « à traiter ». Rien à rendre : rien à l'écran.
 */
export function RestitutionSection() {
  const { restitutions } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const referentials = useReferentials()
  const { data: view, reload } = useRestitutions()
  const [notice, setNotice] = useState<string | null>(null)
  const [chosen, setChosen] = useState<RestitutionLine | null>(null)

  if (view === null || view.lines.length === 0) return null
  const open = view.codes.known && view.codes.conditions.length > 0

  function scanned(code: string) {
    const found = restitutions.repository.find(view!, code)
    if (found.kind === 'ok') {
      setNotice(null)
      return setChosen(found.line)
    }
    setNotice(text.scan[found.kind](code))
  }

  async function save(input: Parameters<typeof restitutions.commands.restitute>[2]) {
    await restitutions.commands.restitute(view!, chosen!, input)
    await reload()
    await runner.refresh()
    runner.syncSoon()
  }

  return (
    <View style={styles.section} testID="restitution-section">
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]} testID="restitution-count">{text.title(view.lines.length)}</Text>
      <Text style={[styles.hint, { color: palette.muted }]}>{text.hint}</Text>
      {!open ? <Banner tone="warning" message={text.notConfigured} testID="restitution-not-configured" /> : null}
      {open ? <ScanBar onCode={scanned} cameraTestID="restitution-scan-camera" /> : null}
      {notice ? <ScanFeedback tone="danger" title={notice} testID="restitution-notice" /> : null}
      {view.lines.map((line) => {
        const code = line.barcode ?? line.servicePackageId
        const settled = line.state?.kind === 'pending' || line.state?.kind === 'sent'
        const details: DetailLine[] = [
          ...(line.tourNumber ? [{ text: text.tour(line.tourNumber), icon: 'truck' as const }] : []),
          ...(line.loadedAt ? [{ text: text.loadedAt(formatDateTime(line.loadedAt)), icon: 'clock' as const }] : []),
        ]
        return (
          <PackageCard key={line.id} barcode={code} status={{ label: statusLabel(referentials, SOURCE, line.status), tone: 'neutral' }} details={details} tone={line.state?.kind === 'refused' ? 'danger' : undefined} testID={`restitution-line-${code}`}>
            {line.state?.kind === 'pending' ? <StageBadge stage="device" label={text.pending} testID={`restitution-pending-${code}`} /> : null}
            {line.state?.kind === 'sent' ? <StageBadge stage="server" label={text.sent} testID={`restitution-sent-${code}`} /> : null}
            {line.state?.kind === 'refused' ? <Text accessibilityRole="alert" style={[styles.hint, { color: palette.danger }]} testID={`restitution-refused-${code}`}>{text.refused(line.state.message)}</Text> : null}
            {open && !settled ? <Button label={text.action} accessibilityLabel={text.actionA11y(code)} icon="undo" size="sm" variant="secondary" inline onPress={() => { setNotice(null); setChosen(line) }} testID={`restitution-open-${code}`} /> : null}
          </PackageCard>
        )
      })}
      <ConditionSheet
        visible={chosen !== null}
        title={text.sheetTitle(chosen?.barcode ?? chosen?.servicePackageId ?? '')}
        saveLabel={text.save}
        conditions={view.codes.conditions}
        testPrefix="restitution"
        onSave={save}
        onClose={() => setChosen(null)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  heading: { ...type.heading },
  hint: { ...type.small },
})
