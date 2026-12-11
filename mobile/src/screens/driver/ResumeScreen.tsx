import { type Href, useRouter } from 'expo-router'
import { useCallback } from 'react'
import { StyleSheet, View } from 'react-native'

import { chronoReading } from '@/driver/resume/chrono'
import type { ActivityDraft } from '@/driver/resume/drafts'
import { activityHref, type ResumableActivity, type ResumePlan } from '@/driver/resume/resumable'
import { fr } from '@/i18n/fr'
import { useServices, useSession } from '@/runtime/AppProvider'
import { useDeviceQuery } from '@/runtime/useDeviceQuery'
import { Banner, Button, Card, EmptyState, ListRow, Screen, Section, StageBadge, Text, type, usePalette } from '@/ui'

import { useSecondTick } from './RunningService'

const t = fr.stopUi.resume
const EMPTY: ResumePlan = { activities: [], stale: [], settled: [] }

/** Ce qu'il y a à reprendre, pour le compte connecté, relu à chaque synchronisation. */
export function useResumePlan() {
  const { resume } = useServices()
  const { state } = useSession()
  const userId = state.status === 'signedIn' ? state.profile.user.id : null
  const organizationId = state.status === 'signedIn' ? state.profile.organization.id : null
  const read = useCallback(async () => (userId === null ? EMPTY : resume.plan({ userId, organizationId: organizationId ?? '' })), [resume, userId, organizationId])

  return useDeviceQuery(read, EMPTY)
}

function ActivityRow({ activity, now, onOpen }: { activity: ResumableActivity; now: number; onOpen: () => void }) {
  const palette = usePalette()

  return (
    <Card onPress={onOpen} testID={`resume-${activity.serviceId}`}>
      <Text style={[type.heading, { color: palette.text }]}>{activity.serviceName ?? t.service(activity.stopSequence, activity.stopName)}</Text>
      <Text style={[type.small, { color: palette.muted }]}>{`${activity.tourNumber}, ${t.service(activity.stopSequence, activity.stopName)}`}</Text>
      {activity.orderNumber ? <Text style={[type.small, { color: palette.muted }]}>{fr.stopUi.people.order(activity.orderNumber)}</Text> : null}
      {activity.startedAt ? <Text style={[type.title, styles.time, { color: palette.text }]}>{chronoReading(activity.startedAt, now).text}</Text> : null}
      {activity.sheet ? <Text style={[type.small, { color: palette.text }]}>{t.form[activity.sheet]}</Text> : null}
      {activity.provisional ? <StageBadge stage="device" label={fr.stopUi.services.provisional} /> : null}
      <Text style={[type.label, { color: palette.primary }]}>{t.resume}</Text>
    </Card>
  )
}

/** Plusieurs activités interrompues : le chauffeur choisit. Les brouillons d'une prestation qui lui a échappé restent ici, jamais rouverts d'eux-mêmes. */
export function ResumeScreen() {
  const router = useRouter()
  const { drafts } = useServices()
  const { state } = useSession()
  const { data: plan, loading, reload } = useResumePlan()
  const now = useSecondTick()

  async function forget(draft: ActivityDraft) {
    if (state.status !== 'signedIn') return
    await drafts.remove({ userId: state.profile.user.id, organizationId: state.profile.organization.id ?? '' }, draft.kind, draft.serviceId)
    await reload()
  }

  return (
    <Screen title={t.title} subtitle={plan.activities.length > 1 ? t.subtitle : null} onBack={() => router.dismissTo('/driver' as Href)}>
      {!loading && plan.activities.length === 0 && plan.stale.length === 0 ? <EmptyState icon="check" title={t.empty} testID="resume-empty" /> : null}
      {plan.activities.map((activity) => <ActivityRow key={activity.serviceId} activity={activity} now={now} onOpen={() => router.push(activityHref(activity) as Href)} />)}
      {plan.stale.length > 0 ? (
        <Section title={t.staleTitle} count={plan.stale.length} testID="resume-stale">
          <Banner tone="warning" message={t.staleHint} />
          <Card flush>
            <View>
              {plan.stale.map((draft) => (
                <ListRow
                  key={`${draft.kind}-${draft.serviceId}`}
                  icon="clipboard"
                  title={t.staleForm(t.form[draft.kind])}
                  trailing={<Button label={t.staleDelete} icon="close" size="sm" variant="tertiary" inline onPress={() => { void forget(draft) }} testID={`resume-forget-${draft.serviceId}`} />}
                />
              ))}
            </View>
          </Card>
        </Section>
      ) : null}
    </Screen>
  )
}

const styles = StyleSheet.create({
  time: { fontVariant: ['tabular-nums'] },
})
