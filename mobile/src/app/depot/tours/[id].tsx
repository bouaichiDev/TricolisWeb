import { useLocalSearchParams } from 'expo-router'

import { TourPrepareScreen } from '@/screens/depot/TourPrepareScreen'

export default function TourPrepare() {
  const { id, depot } = useLocalSearchParams<{ id: string; depot?: string }>()

  return <TourPrepareScreen id={id} depotId={depot} />
}
