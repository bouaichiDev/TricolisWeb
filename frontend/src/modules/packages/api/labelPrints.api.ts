import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

/** Une impression d'étiquette déclarée par l'appareil : réimprimer ne crée jamais de colis. */
export interface LabelPrint {
  id: string
  code: string
  format: string
  reason: string
  destination: string
  outcome: string
  error: string | null
  printedAt: string
  printedBy: string | null
}

export const labelPrintsApi = {
  list: (subjectType: 'package' | 'provisional' | 'pallet' | 'location', subjectId: string) =>
    api.get<ApiResource<LabelPrint[]>>('/label-prints', { query: { subjectType, subjectId } }).then((r) => r.data),
}
