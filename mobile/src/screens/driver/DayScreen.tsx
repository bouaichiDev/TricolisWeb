import { useRouter } from 'expo-router'
import { StyleSheet, View } from 'react-native'

import { daySummaries } from '@/driver/activities/summary'
import { formatMinutes, formatTime, minutesOf } from '@/driver/activities/time'
import type { ActivitySettings, ActivityView, DaySummary } from '@/driver/activities/types'
import { useActivities, useMinuteTick } from '@/driver/activities/useActivities'
import { formatPlainDate } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Banner, Card, family, Icon, LoadingSkeleton, Screen, spacing, Text, type, usePalette } from '@/ui'

import { ActivityAlert } from './ActivityAlert'

const text = fr.activities
const systemClock = () => new Date()

/** L'état d'une durée : officielle, provisoire (appareil, en attente d'envoi) ou en cours : jamais confondus. */
function durationLabel(view: ActivityView, now: Date) {
  const duration = formatMinutes(minutesOf(view, now))
  if (view.provisional) return text.provisional(duration)
  return view.end === null ? text.running(duration) : text.official(duration)
}

function ActivityLine({ view, settings, now }: { view: ActivityView; settings: ActivitySettings; now: Date }) {
  const palette = usePalette()

  return (
    <View style={styles.line} testID={`day-activity-${view.activityId}`}>
      <View style={styles.lineHead}>
        <Icon name="clock" size={14} color={palette.muted} />
        <Text style={[styles.lineTitle, { color: palette.text }]}>{text.rowLabel(view.label, text.span(formatTime(view.start), view.end === null ? null : formatTime(view.end)))}</Text>
      </View>
      <Text style={[styles.small, { color: view.provisional ? palette.warning : palette.muted }]}>{durationLabel(view, now)}</Text>
      {view.corrected ? <Text style={[styles.small, { color: palette.muted }]}>{text.corrected(view.correctionReason)}</Text> : null}
      {view.timeSource === 'device_corrected' ? <Text style={[styles.small, { color: palette.muted }]}>{text.deviceCorrected}</Text> : null}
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
    <Card testID={testID}>
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>{text.dayHeading(heading, date)}</Text>
      {summary.activities.length === 0 ? <Text style={[styles.small, { color: palette.muted }]}>{text.empty}</Text> : (
        <>
          <Banner tone={summary.provisional ? 'warning' : 'info'} message={summary.provisional ? text.dayProvisional : text.dayOfficial} testID={`${testID}-state`} />
          <View style={styles.totals}>
            {totals.map(([label, minutes]) => <Text key={label} style={[styles.total, { color: palette.text }]}>{text.total(label, formatMinutes(minutes))}</Text>)}
          </View>
          <Text style={[styles.small, { color: palette.muted }]}>{text.deduced}</Text>
          {summary.activities.map((view) => <ActivityLine key={view.activityId} view={view} settings={settings} now={now} />)}
        </>
      )}
    </Card>
  )
}

/** Le résumé d'aujourd'hui et d'hier, lu sur l'appareil : provisoire et officiel ne se confondent jamais. */
export function DayScreen({ clock = systemClock }: { clock?: () => Date }) {
  const router = useRouter()
  const { data: state, loading } = useActivities()
  useMinuteTick()
  const back = () => router.back()

  if (state === null) {
    return (
      <Screen title={text.dayTitle} onBack={back}>
        {loading ? <LoadingSkeleton variant="card" label={text.loading} testID="day-loading" /> : <Banner tone="danger" message={text.readFailed} testID="day-error" />}
      </Screen>
    )
  }

  const now = clock()
  const [today, yesterday] = daySummaries(state.activities, state.settings, state.services, now)

  return (
    <Screen title={text.dayTitle} onBack={back}>
      {state.settings.work === null || state.settings.break === null ? <Banner tone="warning" message={text.notConfigured} testID="day-not-configured" /> : null}
      <DaySection summary={today} settings={state.settings} heading={text.today} now={now} testID="day-today" />
      <DaySection summary={yesterday} settings={state.settings} heading={text.yesterday} now={now} testID="day-yesterday" />
    </Screen>
  )
}

const styles = StyleSheet.create({
  heading: { ...type.label },
  small: { ...type.small },
  totals: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs },
  total: { ...type.small, fontFamily: family.semibold, flexBasis: '45%', flexGrow: 1 },
  line: { gap: spacing.xxs },
  lineHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  lineTitle: { ...type.small, fontFamily: family.semibold, flexShrink: 1 },
})
