import { router, useLocalSearchParams } from 'expo-router'

import { StoreScreen } from '@/screens/depot/StoreScreen'

export default function Store() {
  const { depot, location } = useLocalSearchParams<{ depot: string; location?: string }>()

  return <StoreScreen depotId={depot} initialLocation={location} onBack={() => router.back()} />
}
