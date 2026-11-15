import { router, useLocalSearchParams } from 'expo-router'

import { LocationDetailScreen } from '@/screens/depot/LocationDetailScreen'

export default function Location() {
  const { id, depot } = useLocalSearchParams<{ id: string; depot: string }>()

  return <LocationDetailScreen id={id} depotId={depot} onBack={() => router.back()} />
}
