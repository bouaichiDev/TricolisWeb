import { router, useLocalSearchParams } from 'expo-router'

import { useDepotChoice } from '@/screens/depot/DepotPicker'
import { PickupScreen } from '@/screens/depot/flows/PickupScreen'

export default function PickupDetail() {
  const { id, depot, code } = useLocalSearchParams<{ id: string; depot?: string; code?: string }>()
  // Un lien sans dépôt (lien direct, notification) : le dépôt servi de l'agent, jamais un geste sans dépôt.
  const { depotId: fallback } = useDepotChoice()

  return <PickupScreen id={id} depotId={depot ?? fallback ?? ''} initialCode={code} onBack={() => router.back()} />
}
