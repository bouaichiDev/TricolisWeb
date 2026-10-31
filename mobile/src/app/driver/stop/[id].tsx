import { useLocalSearchParams } from 'expo-router'

import { StopScreen } from '@/screens/driver/StopScreen'

export default function Stop() {
  const { id, tour } = useLocalSearchParams<{ id: string; tour: string }>()

  return <StopScreen tourId={tour} stopId={id} />
}
