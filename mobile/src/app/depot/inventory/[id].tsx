import { router, useLocalSearchParams } from 'expo-router'

import { useDepotChoice } from '@/screens/depot/DepotPicker'
import { InventoryScreen } from '@/screens/depot/flows/InventoryScreen'

export default function InventoryDetail() {
  const { id, depot } = useLocalSearchParams<{ id: string; depot?: string }>()
  // Un lien sans dépôt (lien direct, notification) : le dépôt servi de l'agent, jamais un geste sans dépôt.
  const { depotId: fallback } = useDepotChoice()

  return <InventoryScreen id={id} depotId={depot ?? fallback ?? ''} onBack={() => router.back()} />
}
