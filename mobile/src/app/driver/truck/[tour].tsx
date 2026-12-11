import { useLocalSearchParams } from 'expo-router'

import { TruckScreen } from '@/screens/driver/TruckScreen'

export default function Truck() {
  const { tour } = useLocalSearchParams<{ tour: string }>()

  return <TruckScreen tourId={tour} />
}
