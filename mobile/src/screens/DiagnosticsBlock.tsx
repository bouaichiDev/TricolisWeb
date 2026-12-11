import { useCallback, useState } from 'react'
import { StyleSheet } from 'react-native'

import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import type { DiagnosticsView } from '@/offline/diagnostics'
import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'
import { Button, Card, Section, spacing, Text, type, usePalette } from '@/ui'

const seconds = (ms: number) => Math.round(ms / 1000)
const { diagnostics: text } = fr

/** Le fonctionnement de la synchronisation en chiffres, pour le support : aucune donnée métier. Passages et durées tiennent lieu de mesure de batterie. */
export function DiagnosticsBlock() {
  const { diagnostics } = useServices()
  const read = useCallback<() => Promise<DiagnosticsView | null>>(() => diagnostics.read(), [diagnostics])
  const { data } = useDeviceQuery(read, null)
  const palette = usePalette()
  const [open, setOpen] = useState(false)

  if (data === null) return null
  const failures = Object.entries(data.failures).map(([kind, count]) => `${text.failureKinds[kind as keyof typeof text.failureKinds] ?? kind} : ${count}`).join(', ')
  const line = [styles.line, { color: palette.muted }]

  return (
    <Section title={text.title(data.windowDays)} testID="diagnostics">
      <Button label={open ? text.hide : text.show} icon="info" variant="tertiary" inline onPress={() => setOpen(!open)} testID="diagnostics-toggle" />
      {open ? <Card style={styles.card}>
        <Text style={line}>{text.passes(data.passes, seconds(data.durationMs))}</Text>
        {data.lastDurationMs !== null ? <Text style={line}>{text.lastPass(seconds(data.lastDurationMs))}</Text> : null}
        <Text style={line}>{text.traffic(text.bytes(data.bytesSent), text.bytes(data.bytesReceived))}</Text>
        <Text style={line}>{failures === '' ? text.noFailure : text.failures(failures)}</Text>
        {data.lastSuccessAt !== null ? <Text style={line}>{text.lastSuccess(formatDateTime(data.lastSuccessAt))}</Text> : null}
        <Text style={line}>{text.queue(data.queue, data.issues)}</Text>
        <Text style={line}>{text.media(data.mediaFiles, text.bytes(data.mediaBytes))}</Text>
        {data.purgedOperations + data.purgedFiles > 0 ? <Text style={line} testID="diagnostics-purged">{text.purged(data.purgedOperations, data.purgedFiles)}</Text> : null}
      </Card> : null}
    </Section>
  )
}

const styles = StyleSheet.create({
  card: { gap: spacing.xxs },
  line: { ...type.small },
})
