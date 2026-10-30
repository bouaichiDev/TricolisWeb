import { useLocalSearchParams } from 'expo-router'

import { ReceptionDetailScreen } from '@/screens/depot/ReceptionDetailScreen'

export default function ReceptionDetail() {
  const { id } = useLocalSearchParams<{ id: string }>()

  return <ReceptionDetailScreen id={id} />
}
