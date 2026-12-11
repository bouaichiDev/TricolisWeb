import { api } from '@/shared/api/client'

/** Chargement et déchargement des engins de manutention d'une tournée. */
export const tourHandlingEquipmentApi = {
  load: (tourId: string, handlingEquipmentId: string) =>
    api.post<unknown>(`/tours/${tourId}/handling-equipment`, { handlingEquipmentId }),

  unload: (tourId: string, handlingEquipmentId: string) =>
    api.delete<void>(`/tours/${tourId}/handling-equipment/${handlingEquipmentId}`),
}
