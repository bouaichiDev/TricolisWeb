import { useLocalSearchParams } from 'expo-router'

import { LoadingScreen } from '@/screens/driver/LoadingScreen'

export default function Loading() {
  const { id } = useLocalSearchParams<{ id: string }>()

  return <LoadingScreen id={id} />
}
