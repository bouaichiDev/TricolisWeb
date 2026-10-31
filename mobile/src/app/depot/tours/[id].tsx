import { useLocalSearchParams } from 'expo-router'

import { TourPrepareScreen } from '@/screens/depot/TourPrepareScreen'

export default function TourPrepare() {
  const { id } = useLocalSearchParams<{ id: string }>()

  return <TourPrepareScreen id={id} />
}
