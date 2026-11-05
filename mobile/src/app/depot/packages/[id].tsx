import { router, useLocalSearchParams } from 'expo-router'

import { PackageDetailScreen } from '@/screens/depot/PackageDetailScreen'

export default function PackageDetail() {
  const { id, depot } = useLocalSearchParams<{ id: string; depot: string }>()

  return <PackageDetailScreen id={id} depotId={depot} onBack={() => router.back()} />
}
