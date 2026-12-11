import { useLocalSearchParams } from 'expo-router'

import type { DraftKind } from '@/driver/resume/drafts'
import { StopScreen } from '@/screens/driver/StopScreen'

export default function Stop() {
  const { id, tour, service, sheet } = useLocalSearchParams<{ id: string; tour: string; service?: string; sheet?: DraftKind }>()

  return <StopScreen tourId={tour} stopId={id} resume={service ? { serviceId: service, sheet: sheet ?? null } : null} />
}
