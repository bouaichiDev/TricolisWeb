import { useLocalSearchParams } from 'expo-router'

import { StoreScreen } from '@/screens/depot/StoreScreen'

export default function Store() {
  const { depot } = useLocalSearchParams<{ depot: string }>()

  return <StoreScreen depotId={depot} />
}
