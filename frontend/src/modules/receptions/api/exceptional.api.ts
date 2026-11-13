import { api } from '@/shared/api/client'
import type { ApiResource } from '@/shared/api/types'

import type {
  ExceptionalCreation,
  ExceptionalLinkPayload,
  ExceptionalPackagePayload,
  ExceptionalReceptionPayload,
  ReceptionException,
} from '../types/exceptional'
import type { Reception, ReceptionPackage } from '../types/reception'

/**
 * Créations exceptionnelles (écart 4) : hors import, chacune son droit, motif
 * obligatoire. Jamais depuis le scan de constat.
 */
export const exceptionalApi = {
  createReception: (payload: ExceptionalReceptionPayload) =>
    api.post<ApiResource<Reception>>('/receptions/exceptional', payload).then((r) => r.data),

  createPackage: (id: string, payload: ExceptionalPackagePayload) =>
    api.post<ApiResource<ReceptionPackage>>(`/receptions/${id}/exceptional-packages`, payload).then((r) => r.data),

  linkPackage: (id: string, payload: ExceptionalLinkPayload) =>
    api.post<ApiResource<ReceptionPackage>>(`/receptions/${id}/exceptional-links`, payload).then((r) => r.data),

  creations: (id: string) =>
    api.get<ApiResource<ExceptionalCreation[]>>(`/receptions/${id}/exceptional-creations`).then((r) => r.data),

  /** Colis inconnus signalés au dépôt (écart 2). */
  exceptions: (id: string) =>
    api.get<ApiResource<ReceptionException[]>>(`/receptions/${id}/exceptions`).then((r) => r.data),
}
