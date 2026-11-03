import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import { daySummaries } from '@/driver/activities/summary'
import { formatMinutes, formatTime, minutesOf } from '@/driver/activities/time'
import type { ActivitySettings, ActivityView, DaySummary } from '@/driver/activities/types'
import { useActivities, useMinuteTick } from '@/driver/activities/useActivities'
import { formatPlainDate } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Banner, font, radius, Screen, spacing, usePalette } from '@/ui'

import { ActivityAlert } from './ActivityAlert'

const text = fr.activities
const systemClock = () => new Date()

/** L'état d'une durée : officielle, provisoire (appareil, en attente d'envoi) ou en cours — jamais confondus. */
function durationLabel(view: ActivityView, now: Date) {
  const duration = formatMinutes(minutesOf(view, now))
  if (view.provisional) return text.provisional(duration)
  return view.end === null ? text.running(duration) : text.official(duration)
}

function ActivityLine({ view, settings, now }: { view: ActivityView; settings: ActivitySettings; now: Date }) {
  const palette = usePalette()

  return (
    <View style={styles.line} testID={`day-activity-${view.activityId}`}>
      <Text style={{ color: palette.text }}>{text.rowLabel(view.label, text.span(formatTime(view.start), view.end === null ? null : formatTime(view.end)))}</Text>
      <Text style={{ color: view.provisional ? palette.warning : palette.muted }}>{durationLabel(view, now)}</Text>
      {view.corrected ? <Text style={{ color: palette.muted }}>{text.corrected(view.correctionReason)}</Text> : null}
      {view.timeSource === 'device_corrected' ? <Text style={{ color: palette.muted }}>{text.deviceCorrected}</Text> : null}
      <ActivityAlert view={view} settings={settings} now={now} />
    </View>
  )
}

function DaySection({ summary, settings, heading, now, testID }: { summary: DaySummary; settings: ActivitySettings; heading: string; now: Date; testID: string }) {
  const palette = usePalette()
  const totals = [
    [text.totals.work, summary.work], [text.totals.breaks, summary.breaks], [text.totals.shortBreaks, summary.shortBreaks], [text.totals.waiting, summary.waiting],
    [text.totals.service, summary.service], [text.totals.drivingAndOther, summary.drivingAndOther],
  ] as const
  const date = formatPlainDate(summary.day)

  return (
    <View style={[styles.section, { backgroundColor: palette.surface, borderColor: palette.border }]} testID={testID}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>{text.dayHeading(heading, date)}</Text>
      {summary.activities.length === 0 ? <Text style={{ color: palette.muted }}>{text.empty}</Text> : (
        <>
          <Banner tone={summary.provisional ? 'warning' : 'info'} message={summary.provisional ? text.dayProvisional : text.dayOfficial} testID={`${testID}-state`} />
          {totals.map(([label, minutes]) => <Text key={label} style={{ color: palette.text }}>{text.total(label, formatMinutes(minutes))}</Text>)}
          <Text style={{ color: palette.muted }}>{text.deduced}</Text>
          {summary.activities.map((view) => <ActivityLine key={view.activityId} view={view} settings={settings} now={now} />)}
        </>
      )}
    </View>
  )
}

/** Le résumé d'aujourd'hui et d'hier, lu sur l'appareil : provisoire et officiel ne se confondent jamais. */
export function DayScreen({ clock = systemClock }: { clock?: () => Date }) {
  const { data: state, loading } = useActivities()
  useMinuteTick()

  if (state === null) {
    return (
      <Screen title={text.dayTitle}>
        {loading ? <ActivityIndicator accessibilityLabel={text.loading} testID="day-loading" /> : <Banner tone="danger" message={text.readFailed} testID="day-error" />}
      </Screen>
    )
  }

  const now = clock()
  const [today, yesterday] = daySummaries(state.activities, state.settings, state.services, now)

  return (
    <Screen title={text.dayTitle}>
      {state.settings.work === null || state.settings.break === null ? <Banner tone="warning" message={text.notConfigured} testID="day-not-configured" /> : null}
      <DaySection summary={today} settings={state.settings} heading={text.today} now={now} testID="day-today" />
      <DaySection summary={yesterday} settings={state.settings} heading={text.yesterday} now={now} testID="day-yesterday" />
    </Screen>
  )
}

const styles = StyleSheet.create({
  section: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  heading: { fontSize: font.heading, fontWeight: '600' },
  line: { gap: 2 },
})
