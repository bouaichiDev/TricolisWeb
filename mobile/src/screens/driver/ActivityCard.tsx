import { useRouter } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'

import { type ActivityAction, activityActions } from '@/driver/activities/actions'
import { breakReminder } from '@/driver/activities/breakReminder'
import { formatMinutes, formatTime, localDay, minutesOf } from '@/driver/activities/time'
import type { ActivityView } from '@/driver/activities/types'
import { useActivities, useMinuteTick } from '@/driver/activities/useActivities'
import { formatDate } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, font, radius, spacing, usePalette } from '@/ui'

import { ActivityAlert } from './ActivityAlert'

const text = fr.activities
const systemClock = () => new Date()

const buttonLabel = (action: ActivityAction) => {
  if (action.kind === 'start') return action.role === 'work' ? text.startWork : action.role === 'break' ? text.startBreak : action.label
  return action.role === 'work' ? text.endWork : action.role === 'break' ? text.endBreak : text.endOther(action.label)
}
/** Rôle plutôt que code quand il y en a un : le parcours ne dépend pas du code configuré. */
const buttonId = (action: ActivityAction) => `activity-${action.kind}-${action.role === 'other' ? action.code : action.role}`

/** Une activité ouverte et son temps écoulé ; provisoire tant qu'une heure n'est pas confirmée. */
function OpenLine({ view, now }: { view: ActivityView; now: Date }) {
  const palette = usePalette()
  const otherDay = localDay(new Date(view.start)) !== localDay(now)

  return (
    <View testID={`activity-open-${view.activityId}`}>
      <Text style={[styles.open, { color: palette.text }]}>{text.open(view.label, formatMinutes(minutesOf(view, now)))}</Text>
      {otherDay ? <Text style={{ color: palette.warning }}>{text.sinceDay(formatDate(view.start), formatTime(view.start))}</Text> : null}
      {view.provisional ? <Text style={{ color: palette.muted }}>{text.pendingSend}</Text> : null}
    </View>
  )
}

/**
 * Le temps de travail à l'accueil du chauffeur : ce qui est ouvert, les gestes
 * de l'instant, le rappel de pause — qui ne bloque jamais rien. Tout s'écrit
 * sur l'appareil, hors ligne compris ; `clock` s'injecte dans les tests.
 */
export function ActivityCard({ clock = systemClock }: { clock?: () => Date }) {
  const { activities } = useServices()
  const { runner } = useSync()
  const router = useRouter()
  const palette = usePalette()
  const { data: state, loading, reload } = useActivities()
  const [notice, setNotice] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useMinuteTick()

  if (state === null) {
    return loading
      ? <ActivityIndicator accessibilityLabel={text.loading} testID="activities-loading" />
      : <Banner tone="danger" message={text.readFailed} testID="activities-error" />
  }

  const now = clock()
  const reminder = breakReminder(state.activities, state.settings, now)
  const configured = state.settings.work !== null && state.settings.break !== null

  // Deux appuis avant le prochain rendu n'écrivent qu'une déclaration : les commandes rendent celle déjà écrite.
  async function perform(action: ActivityAction) {
    setBusy(true)
    setNotice(null)
    try {
      if (action.kind === 'start') await activities.commands.start(state!, action.code)
      else await activities.commands.end(action.view)
      await reload()
      await runner.refresh()
      runner.syncSoon()
    } catch (error) {
      setNotice(error instanceof Error && error.message !== '' ? error.message : text.failed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <View style={[styles.card, { backgroundColor: palette.surface, borderColor: palette.border }]} testID="activity-card">
      <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>{text.title}</Text>
      {!configured ? <Banner tone="warning" message={text.notConfigured} testID="activities-not-configured" /> : null}
      {state.open.length === 0 ? <Text style={{ color: palette.muted }} testID="activity-off-duty">{text.offDuty}</Text> : null}
      {state.open.map((view) => (
        <View key={view.activityId} style={styles.openBlock}>
          <OpenLine view={view} now={now} />
          <ActivityAlert view={view} settings={state.settings} now={now} />
        </View>
      ))}
      {reminder?.due ? (
        <>
          <Banner tone="warning" message={text.reminder(formatMinutes(reminder.durationMinutes), formatMinutes(reminder.afterMinutes))} testID="break-reminder" />
          <Text style={{ color: palette.muted }} testID="break-worked">
            {text.worked(formatMinutes(reminder.workedWithoutBreakMinutes))}{reminder.provisional ? ` · ${text.pendingSend}` : ''}
          </Text>
        </>
      ) : null}
      {state.refused !== null ? <Banner tone="danger" message={text.refused(state.refused)} testID="activity-refused" /> : null}
      {notice !== null ? <Banner tone="danger" message={notice} testID="activity-notice" /> : null}
      {activityActions(state).map((action) => (
        <Button
          key={`${action.kind}-${action.kind === 'end' ? action.view.activityId : action.code}`}
          label={buttonLabel(action)}
          accessibilityLabel={action.kind === 'start' ? text.startA11y(action.label) : text.endA11y(action.label)}
          variant={action.kind === 'end' ? 'secondary' : 'primary'}
          disabled={busy || (action.kind === 'start' && action.disabled)}
          onPress={() => { void perform(action) }}
          testID={buttonId(action)}
        />
      ))}
      <Button label={text.dayOpen} variant="secondary" onPress={() => router.push('/driver/day')} testID="open-day" />
    </View>
  )
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: spacing.md, gap: spacing.sm },
  heading: { fontSize: font.heading, fontWeight: '600' },
  open: { fontWeight: '600' },
  openBlock: { gap: spacing.xs },
})
