import { useRouter } from 'expo-router'

import { useRestitutions } from '@/driver/restitution/useRestitutions'
import { fr } from '@/i18n/fr'
import { EmptyState, Screen } from '@/ui'

import { RestitutionSection } from './RestitutionSection'

/** Le détail des colis à restituer, ouvert depuis l'accueil, le scanner ou l'activité. */
export function RestitutionScreen() {
  const router = useRouter()
  const { data: view, loading } = useRestitutions()
  const empty = !loading && (view === null || view.lines.length === 0)

  return (
    <Screen title={fr.driver.ui.restitution.screenTitle} onBack={() => router.back()}>
      {empty ? <EmptyState icon="undo" title={fr.driver.ui.restitution.empty} testID="restitution-empty" /> : <RestitutionSection />}
    </Screen>
  )
}
