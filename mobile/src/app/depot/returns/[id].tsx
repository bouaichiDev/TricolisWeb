import { router, useLocalSearchParams } from 'expo-router'

import { ReturnDetailScreen } from '@/screens/depot/ReturnDetailScreen'

export default function TourReturn() {
  const { id, confirm } = useLocalSearchParams<{ id: string; confirm?: string }>()

  return <ReturnDetailScreen tourId={id} initialCode={confirm} onBack={() => router.back()} />
}
