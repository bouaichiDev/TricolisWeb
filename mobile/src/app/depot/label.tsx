import { router, useLocalSearchParams } from 'expo-router'

import type { LabelKind } from '@/labels/document'
import { LabelScreen } from '@/screens/depot/LabelScreen'

export default function Label() {
  const { kind, id, depot } = useLocalSearchParams<{ kind: LabelKind; id: string; depot: string }>()

  return <LabelScreen kind={kind} id={id} depotId={depot} onBack={() => router.back()} />
}
