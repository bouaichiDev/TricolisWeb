import { fr } from '@/i18n/fr'
import { Screen } from '@/ui'

import { ActivityCard } from './ActivityCard'

/** Provisoire : le temps de travail du jour, le même qu'à l'accueil. L'écran `driver/day` détaille les journées. */
export function DriverActivityScreen() {
  return <Screen title={fr.activityScreen.title} brand><ActivityCard /></Screen>
}
