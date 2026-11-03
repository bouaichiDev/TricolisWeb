import { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { statusLabel, useReferentials } from '@/depot/receptions/useReceptions'
import type { RestitutionLine } from '@/driver/restitution/types'
import { useRestitutions } from '@/driver/restitution/useRestitutions'
import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, font, radius, spacing, usePalette } from '@/ui'

import { CameraScanner } from '../depot/CameraScanner'
import { ScanField } from '../depot/ScanField'
import { ConditionSheet } from './ConditionSheet'

const SOURCE = 'order_service_package'
const { restitution: text } = fr

/**
 * Sur l'accueil du chauffeur : les colis restés dans son camion alors que leur
 * tournée lui a échappé. Seul geste possible, les rendre au dépôt (scan ou choix, état,
 * motif, photos) : ni accès à la tournée, ni livraison. « En attente d'envoi »
 * jusqu'à l'accusé ; un conflit ou un refus se lit ici et dans « à traiter ». Rien à rendre : rien à l'écran.
 */
export function RestitutionSection() {
  const { restitutions } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const referentials = useReferentials()
  const { data: view, reload } = useRestitutions()
  const [notice, setNotice] = useState<string | null>(null)
  const [chosen, setChosen] = useState<RestitutionLine | null>(null)
  const [camera, setCamera] = useState(false)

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
      <Text style={{ color: palette.muted }}>{text.hint}</Text>
      {!open ? <Banner tone="warning" message={text.notConfigured} testID="restitution-not-configured" /> : null}
      {open ? <ScanField onCode={scanned} autoFocus={false} /> : null}
      {open ? <Button label={fr.receptions.scanCamera} variant="secondary" onPress={() => setCamera(true)} testID="restitution-scan-camera" /> : null}
      {notice ? <Banner tone="danger" message={notice} testID="restitution-notice" /> : null}
      {view.lines.map((line) => {
        const code = line.barcode ?? line.servicePackageId
        const settled = line.state?.kind === 'pending' || line.state?.kind === 'sent'
        return (
          <View key={line.id} style={[styles.row, { backgroundColor: palette.surface, borderColor: line.state?.kind === 'refused' ? palette.danger : palette.border }]} testID={`restitution-line-${code}`}>
            <Text style={{ color: palette.text, fontWeight: '600' }}>{code}</Text>
            {line.tourNumber ? <Text style={{ color: palette.muted }}>{text.tour(line.tourNumber)}</Text> : null}
            <Text style={{ color: palette.text }}>{statusLabel(referentials, SOURCE, line.status)}</Text>
            {line.loadedAt ? <Text style={{ color: palette.muted }}>{text.loadedAt(formatDateTime(line.loadedAt))}</Text> : null}
            {line.state?.kind === 'pending' ? <Text style={{ color: palette.warning }} testID={`restitution-pending-${code}`}>{text.pending}</Text> : null}
            {line.state?.kind === 'sent' ? <Text style={{ color: palette.muted }} testID={`restitution-sent-${code}`}>{text.sent}</Text> : null}
            {line.state?.kind === 'refused' ? <Text accessibilityRole="alert" style={{ color: palette.danger }} testID={`restitution-refused-${code}`}>{text.refused(line.state.message)}</Text> : null}
            {open && !settled ? <Button label={text.action} accessibilityLabel={text.actionA11y(code)} variant="secondary" onPress={() => { setNotice(null); setChosen(line) }} testID={`restitution-open-${code}`} /> : null}
          </View>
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
      <CameraScanner visible={camera} onCode={(code) => { setCamera(false); scanned(code) }} onClose={() => setCamera(false)} />
    </View>
  )
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  heading: { fontSize: font.heading, fontWeight: '600' },
  row: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
})
