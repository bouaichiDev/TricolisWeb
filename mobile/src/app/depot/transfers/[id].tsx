import { router, useLocalSearchParams } from 'expo-router'

import { useDepotChoice } from '@/screens/depot/DepotPicker'
import { TransferScreen } from '@/screens/depot/flows/TransferScreen'

export default function TransferDetail() {
  const { id, depot } = useLocalSearchParams<{ id: string; depot?: string }>()
  // Un lien sans dépôt (lien direct, notification) : le dépôt servi de l'agent, jamais un geste sans dépôt.
  const { depotId: fallback } = useDepotChoice()

  return <TransferScreen id={id} depotId={depot ?? fallback ?? ''} onBack={() => router.back()} />
}
