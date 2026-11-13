/** Comment l'agent a saisi un code : douchette, caméra, clavier (`mobile.depot.entry_modes`). Reporté à l'audit du geste. */
export type EntryMode = 'scanner' | 'camera' | 'manual'

/** Une photo prise sur l'appareil : son fichier et son empreinte, seule citée par l'opération. */
export interface Photo {
  path: string
  sha256: string
}

/** Photos par constat ou par préparation, comme la preuve chauffeur. */
export const MAX_PHOTOS = 5

/** Une photo, plusieurs ou aucune : sans doublon (même empreinte), au plus `MAX_PHOTOS`. */
export function distinctPhotos(photos: Photo | readonly Photo[] | undefined): Photo[] {
  const list: readonly Photo[] = photos === undefined ? [] : 'sha256' in photos ? [photos] : photos
  return list.filter((photo, index) => list.findIndex((other) => other.sha256 === photo.sha256) === index).slice(0, MAX_PHOTOS)
}

/** Une photo de plus à la liste : la même (même empreinte) n'est pas reprise, et pas au-delà de `MAX_PHOTOS`. */
export const withPhoto = (current: readonly Photo[], taken: Photo): Photo[] => distinctPhotos([...current, taken])
