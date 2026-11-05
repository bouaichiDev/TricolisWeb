import { router, useLocalSearchParams } from 'expo-router'

import { TourPrepareScreen } from '@/screens/depot/TourPrepareScreen'

export default function TourPrepare() {
  const { id, depot, line } = useLocalSearchParams<{ id: string; depot?: string; line?: string }>()

  return <TourPrepareScreen id={id} depotId={depot} initialCode={line} onBack={() => router.back()} />
}
