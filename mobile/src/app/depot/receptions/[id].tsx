import { router, useLocalSearchParams } from 'expo-router'

import { ReceptionDetailScreen } from '@/screens/depot/ReceptionDetailScreen'

export default function ReceptionDetail() {
  const { id, check } = useLocalSearchParams<{ id: string; check?: string }>()

  return <ReceptionDetailScreen id={id} initialCode={check} onBack={() => router.back()} />
}
