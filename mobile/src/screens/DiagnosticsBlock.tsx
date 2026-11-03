import { useCallback } from 'react'
import { StyleSheet, Text, View } from 'react-native'

import { formatDateTime } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import type { DiagnosticsView } from '@/offline/diagnostics'
import { useServices } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'
import { font, radius, spacing, usePalette } from '@/ui'

const seconds = (ms: number) => Math.round(ms / 1000)
const { diagnostics: text } = fr

/** Le fonctionnement de la synchronisation en chiffres, pour le support : aucune donnée métier. Passages et durées tiennent lieu de mesure de batterie. */
export function DiagnosticsBlock() {
  const { diagnostics } = useServices()
  const read = useCallback<() => Promise<DiagnosticsView | null>>(() => diagnostics.read(), [diagnostics])
  const { data } = useDeviceQuery(read, null)
  const palette = usePalette()

  if (data === null) return null
  const failures = Object.entries(data.failures).map(([kind, count]) => `${kind} ${count}`).join(', ')

  return (
    <View style={[styles.block, { borderColor: palette.border }]} testID="diagnostics">
      <Text style={[styles.heading, { color: palette.text }]}>{text.title(data.windowDays)}</Text>
      <Text style={{ color: palette.muted }}>{text.passes(data.passes, seconds(data.durationMs))}</Text>
      {data.lastDurationMs !== null ? <Text style={{ color: palette.muted }}>{text.lastPass(seconds(data.lastDurationMs))}</Text> : null}
      <Text style={{ color: palette.muted }}>{text.traffic(text.bytes(data.bytesSent), text.bytes(data.bytesReceived))}</Text>
      <Text style={{ color: palette.muted }}>{failures === '' ? text.noFailure : text.failures(failures)}</Text>
      {data.lastSuccessAt !== null ? <Text style={{ color: palette.muted }}>{text.lastSuccess(formatDateTime(data.lastSuccessAt))}</Text> : null}
      <Text style={{ color: palette.muted }}>{text.queue(data.queue, data.issues)}</Text>
      <Text style={{ color: palette.muted }}>{text.media(data.mediaFiles, text.bytes(data.mediaBytes))}</Text>
      {data.purgedOperations + data.purgedFiles > 0 ? <Text style={{ color: palette.muted }} testID="diagnostics-purged">{text.purged(data.purgedOperations, data.purgedFiles)}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  block: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, padding: spacing.md, gap: 2 },
  heading: { fontSize: font.body, fontWeight: '600' },
})
