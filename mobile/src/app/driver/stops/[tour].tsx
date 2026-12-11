import { useLocalSearchParams } from 'expo-router'

import { TourStopsScreen } from '@/screens/driver/TourStopsScreen'

export default function TourStops() {
  const { tour } = useLocalSearchParams<{ tour: string }>()

  return <TourStopsScreen tourId={tour} />
}
