import { useLocalSearchParams } from 'expo-router'

import { PackageSearchScreen } from '@/screens/depot/PackageSearchScreen'

export default function PackageSearch() {
  const { q } = useLocalSearchParams<{ q?: string }>()

  return <PackageSearchScreen initialQuery={q} />
}
