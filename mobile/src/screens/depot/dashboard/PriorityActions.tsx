import { useRouter } from 'expo-router'

import { ALERT_ROUTES, type DepotStats } from '@/depot/dashboard/stats'
import { fr } from '@/i18n/fr'
import { Card, ListRow, Section, Text, type as typography, usePalette } from '@/ui'

const t = fr.depotDashboard

/**
 * Les actions prioritaires, dans l'ordre d'urgence du serveur. Chacune ouvre son écran ; celles traitées au
 * back-office (anomalies, réclamations) restent lisibles, sans lien qui mènerait à un écran vide.
 */
export function PriorityActions({ alerts, depotId }: { alerts: DepotStats['alerts']; depotId: string }) {
  const router = useRouter()
  const palette = usePalette()
  const total = alerts.reduce((sum, alert) => sum + alert.count, 0)

  return (
    <Section title={t.priority} count={total} testID="dashboard-priority">
      {alerts.length === 0 ? <Text style={[typography.small, { color: palette.muted }]} testID="dashboard-all-clear">{t.allClear}</Text> : (
        <Card flush>
          {alerts.map((alert) => {
            const route = alert.target === null ? null : ALERT_ROUTES[alert.target] ?? null
            const label = t.alerts[alert.code]?.(alert.count) ?? `${alert.code} : ${alert.count}`
            return (
              <ListRow
                key={alert.code}
                icon="alert"
                iconTone={alert.code === 'departures_at_risk' || alert.code === 'late_receptions' ? 'danger' : 'warning'}
                title={label}
                onPress={route === null ? undefined : () => router.push((route === '/depot/store' ? `${route}?depot=${depotId}` : route) as never)}
                testID={`alert-${alert.code}`}
              />
            )
          })}
        </Card>
      )}
    </Section>
  )
}
