import { router, useLocalSearchParams } from 'expo-router'

import { PickupScreen } from '@/screens/depot/flows/PickupScreen'

export default function PickupDetail() {
  const { id, depot, code } = useLocalSearchParams<{ id: string; depot: string; code?: string }>()

  return <PickupScreen id={id} depotId={depot} initialCode={code} onBack={() => router.back()} />
}
