import { useLocalSearchParams } from 'expo-router'

import { ReturnDetailScreen } from '@/screens/depot/ReturnDetailScreen'

export default function TourReturn() {
  const { id } = useLocalSearchParams<{ id: string }>()

  return <ReturnDetailScreen tourId={id} />
}
