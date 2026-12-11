import { useRouter } from 'expo-router'
import { useState } from 'react'
import { StyleSheet, View } from 'react-native'

import { type ActivityAction, activityActions } from '@/driver/activities/actions'
import { breakReminder } from '@/driver/activities/breakReminder'
import { nextBreak } from '@/driver/activities/nextBreak'
import { formatMinutes, formatTime, localDay, minutesOf } from '@/driver/activities/time'
import type { ActivityView } from '@/driver/activities/types'
import { useActivities, useMinuteTick } from '@/driver/activities/useActivities'
import { formatDate } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { useServices, useSync } from '@/runtime/AppProvider'
import { Banner, Button, Card, family, Icon, LoadingSkeleton, spacing, Text, type, usePalette } from '@/ui'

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
      {otherDay ? <Text style={[styles.small, { color: palette.warning }]}>{text.sinceDay(formatDate(view.start), formatTime(view.start))}</Text> : null}
      {view.provisional ? <Text style={[styles.small, { color: palette.warning }]}>{text.pendingSend}</Text> : null}
    </View>
  )
}

/**
 * Le temps de travail du chauffeur : ce qui est ouvert, la prochaine pause, les gestes de l'instant,
 * en rangée. Le rappel de pause, une règle de l'entreprise, ne bloque jamais rien. Tout s'écrit sur
 * l'appareil, hors ligne compris ; `quiet` : sur un écran dont l'action principale est ailleurs ; `clock` s'injecte dans les tests.
 */
export function ActivityCard({ clock = systemClock, quiet = false }: { clock?: () => Date; quiet?: boolean }) {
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
      ? <LoadingSkeleton rows={1} label={text.loading} testID="activities-loading" />
      : <Banner tone="danger" message={text.readFailed} testID="activities-error" />
  }

  const now = clock()
  const reminder = breakReminder(state.activities, state.settings, now)
  const upcoming = nextBreak(reminder, state)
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
    <Card testID="activity-card">
      <View style={styles.head}>
        <Icon name="clock" size={18} color={palette.primary} />
        <Text accessibilityRole="header" style={[styles.heading, { color: palette.text }]}>{text.title}</Text>
        <Button label={text.dayOpen} variant="tertiary" size="sm" inline onPress={() => router.push('/driver/day')} testID="open-day" />
      </View>
      {!configured ? <Banner tone="warning" message={text.notConfigured} testID="activities-not-configured" /> : null}
      {state.open.length === 0 ? <Text style={[styles.small, { color: palette.muted }]} testID="activity-off-duty">{text.offDuty}</Text> : null}
      {state.open.map((view) => (
        <View key={view.activityId} style={styles.openBlock}>
          <OpenLine view={view} now={now} />
          <ActivityAlert view={view} settings={state.settings} now={now} />
        </View>
      ))}
      {upcoming ? <Text style={[styles.small, { color: palette.muted }]} testID="break-next">{fr.driver.ui.activity.nextBreak(formatMinutes(upcoming.inMinutes), formatMinutes(upcoming.durationMinutes))}</Text> : null}
      {reminder?.due ? (
        <>
          <Banner tone="warning" message={text.reminder(formatMinutes(reminder.durationMinutes), formatMinutes(reminder.afterMinutes))} testID="break-reminder" />
          <Text style={[styles.small, { color: palette.muted }]} testID="break-worked">
            {text.worked(formatMinutes(reminder.workedWithoutBreakMinutes))}{reminder.provisional ? ` · ${text.pendingSend}` : ''}
          </Text>
        </>
      ) : null}
      {state.refused !== null ? <Banner tone="danger" message={text.refused(state.refused)} testID="activity-refused" /> : null}
      {notice !== null ? <Banner tone="danger" message={notice} testID="activity-notice" /> : null}
      <View style={styles.actions}>
        {activityActions(state).map((action) => (
          <Button
            key={`${action.kind}-${action.kind === 'end' ? action.view.activityId : action.code}`}
            label={buttonLabel(action)}
            accessibilityLabel={action.kind === 'start' ? text.startA11y(action.label) : text.endA11y(action.label)}
            variant={!quiet && action.kind === 'start' && action.role === 'work' ? 'primary' : 'secondary'}
            size="sm"
            inline
            disabled={busy || (action.kind === 'start' && action.disabled)}
            onPress={() => { void perform(action) }}
            testID={buttonId(action)}
          />
        ))}
      </View>
    </Card>
  )
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  heading: { ...type.label, flex: 1 },
  open: { ...type.body, fontFamily: family.semibold },
  small: { ...type.small },
  openBlock: { gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
})
