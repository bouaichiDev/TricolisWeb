import { useCallback, useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { LABEL_FORMATS, type LabelFormat, labelHtml, type LabelKind, labelProblem, type PrintReason } from '@/labels/document'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { failureMessage } from '@/runtime/storageMessage'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'
import { Banner, Button, Chip, LoadingSkeleton, Screen, Section, Segmented, spacing, Text, type, usePalette } from '@/ui'

import { LabelPreview } from './LabelPreview'

const t = fr.depotLabels

/**
 * Générer, voir et imprimer une étiquette (objectif 7) : colis (réimpression, code-barres abîmé, code externe non
 * conforme), colis sans fiche, palette, emplacement. Aperçu dessiné sur l'appareil, format au choix, destination
 * réellement disponible ; chaque envoi et chaque échec sont tracés. Une réimpression ne crée jamais de colis.
 */
export function LabelScreen({ kind, id, depotId, onBack }: { kind: LabelKind; id: string; depotId: string; onBack?: () => void }) {
  const { labelContent, printers, labelHistory } = useServices()
  const { runner } = useSync()
  const palette = usePalette()
  const read = useCallback(() => labelContent(kind, id, depotId), [labelContent, kind, id, depotId])
  const { data: content, loading } = useDeviceQuery(read, null)
  const [format, setFormat] = useState<LabelFormat>('100x50')
  const [reason, setReason] = useState<PrintReason>(kind === 'package' ? 'reprint' : 'new')
  const [destination, setDestination] = useState('system')
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; message: string } | null>(null)

  if (content === null) return <Screen title={t.title} onBack={onBack}>{loading ? <LoadingSkeleton variant="card" rows={2} /> : <Banner tone="warning" message={t.notFound} testID="label-not-found" />}</Screen>
  const problem = labelProblem(content)
  const adapter = printers.find((entry) => entry.id === destination) ?? printers[0]
  const availability = adapter.availability()

  async function print() {
    if (content === null) return
    try {
      await adapter.print(labelHtml(content, format), format)
      await labelHistory.record(depotId, content, format, reason, adapter.id, 'dispatched')
      setNotice({ tone: 'success', message: t.dispatched })
    } catch (failure) {
      await labelHistory.record(depotId, content, format, reason, adapter.id, 'failed', failureMessage(failure))
      setNotice({ tone: 'danger', message: t.failed(failureMessage(failure)) })
    }
    runner.syncSoon()
  }

  return (
    <Screen title={t.title} subtitle={content.code} onBack={onBack}>
      <LabelPreview content={content} format={format} />
      {problem ? <Banner tone="danger" message={problem} testID="label-problem" /> : null}
      <Segmented options={(Object.keys(LABEL_FORMATS) as LabelFormat[]).map((value) => ({ value, label: t.format(value), testID: `label-format-${value}` }))} value={format} onChange={setFormat} />
      {kind === 'package' ? (
        <Section title={t.reason}>
          <View style={styles.row}>
            {(['reprint', 'damaged_barcode', 'external_non_compliant'] as const).map((value) => <Chip key={value} label={t.reasons[value]} selected={reason === value} onPress={() => setReason(value)} testID={`label-reason-${value}`} />)}
          </View>
        </Section>
      ) : null}
      <Section title={t.destination}>
        <View style={styles.row}>
          {printers.map((entry) => <Chip key={entry.id} label={entry.label} selected={destination === entry.id} onPress={() => setDestination(entry.id)} testID={`label-destination-${entry.id}`} />)}
        </View>
        {availability.ok ? null : <Text style={[type.small, { color: palette.muted }]} testID="label-unavailable">{availability.reason}</Text>}
      </Section>
      {notice ? <Banner tone={notice.tone} message={notice.message} testID="label-notice" /> : null}
      <Button label={t.print} icon="file" disabled={!availability.ok || problem !== null} onPress={() => { void print() }} testID="label-print" />
    </Screen>
  )
}

const styles = StyleSheet.create({ row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm } })
