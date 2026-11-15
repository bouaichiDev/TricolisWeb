import { router, useLocalSearchParams } from 'expo-router'

import { InventoryScreen } from '@/screens/depot/flows/InventoryScreen'

export default function InventoryDetail() {
  const { id, depot } = useLocalSearchParams<{ id: string; depot: string }>()

  return <InventoryScreen id={id} depotId={depot} onBack={() => router.back()} />
}
