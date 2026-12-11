import { useRouter } from 'expo-router'

import { statusLabel } from '@/depot/receptions/useReceptions'
import { daySummaries } from '@/driver/activities/summary'
import { formatMinutes } from '@/driver/activities/time'
import { useActivities } from '@/driver/activities/useActivities'
import { tourPhase } from '@/driver/tours/overview'
import { useRestitutions } from '@/driver/restitution/useRestitutions'
import { useDriverOverview } from '@/driver/tours/useOverview'
import { formatPlainDate } from '@/i18n/dates'
import { fr } from '@/i18n/fr'
import { Banner, Card, EmptyState, ListRow, Screen, Section, StatusBadge } from '@/ui'

import { ActivityCard } from './ActivityCard'
import { RestitutionCard } from './RestitutionCard'
import { StatRow, StatTile } from './StatTile'

const text = fr.driver.ui.activity
const systemClock = () => new Date()

/** L'activité du chauffeur : ses gestes et son temps de travail, la journée en chiffres, ses retours et ses colis à restituer. */
export function DriverActivityScreen({ clock = systemClock }: { clock?: () => Date }) {
  const router = useRouter()
  const restituting = (useRestitutions().data?.lines.length ?? 0) > 0
  const { data: state } = useActivities()
  const { data: overview, loading } = useDriverOverview()
  const today = state === null ? null : daySummaries(state.activities, state.settings, state.services, clock())[0]

  return (
    <Screen title={fr.activityScreen.title} brand>
      <ActivityCard clock={clock} />
      {today && today.activities.length > 0 ? (
        <Section title={text.today} testID="activity-today">
          <StatRow>
            <StatTile label={text.work} value={formatMinutes(today.work)} icon="clock" />
            <StatTile label={text.breaks} value={formatMinutes(today.breaks)} icon="timer" />
            <StatTile label={text.waiting} value={formatMinutes(today.waiting)} icon="history" />
          </StatRow>
          {today.provisional ? <Banner tone="warning" message={fr.activities.dayProvisional} testID="activity-today-provisional" /> : null}
        </Section>
      ) : null}
      <RestitutionCard />
      <Section title={text.returns} count={overview.returns.length}>
        {overview.returns.length === 0 && !loading && !restituting ? <EmptyState icon="undo" title={text.noReturn} testID="activity-no-return" /> : null}
        {overview.returns.length > 0 ? (
          <Card flush>
            {overview.returns.map((tour) => {
              const toFinish = tourPhase(tour, overview.referentials) === 'returnOnly'
              return (
                <ListRow
                  key={tour.id}
                  icon="truck"
                  iconTone={toFinish ? 'warning' : 'neutral'}
                  title={tour.number}
                  subtitle={[formatPlainDate(tour.date), statusLabel(overview.referentials, 'tour', tour.status)].join(', ')}
                  trailing={<StatusBadge label={toFinish ? text.returnState.toFinish : text.returnState.onRoad} tone={toFinish ? 'warning' : 'info'} />}
                  onPress={() => router.push(`/driver/truck/${tour.id}`)}
                  testID={`activity-return-${tour.number}`}
                />
              )
            })}
          </Card>
        ) : null}
      </Section>
    </Screen>
  )
}
