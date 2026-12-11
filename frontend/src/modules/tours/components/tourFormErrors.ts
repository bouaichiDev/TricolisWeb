import { ApiError } from '@/shared/api/client'

/**
 * Pose le refus du serveur sur les champs du formulaire.
 *
 * La date de la tournée n'est pas un champ : elle se lit sur le départ prévu.
 * Une erreur du serveur sur `tourDate` (chauffeur ou véhicule déjà pris ce
 * jour-là, par exemple) est donc portée par `plannedStartAt`, faute de quoi
 * aucun champ ne la montrerait.
 */
export function withFormFieldNames(error: unknown): unknown {
  if (!(error instanceof ApiError)) return error

  const { tourDate, ...others } = error.errors
  const merged = tourDate === undefined ? others : { ...others, plannedStartAt: [...tourDate, ...(others.plannedStartAt ?? [])] }

  // Un champ montre un seul message : on réunit donc tous les refus de disponibilité
  // (« X n’est pas disponible : … ») d'un même champ, sinon seul le premier serait lu.
  const errors = Object.fromEntries(Object.entries(merged).map(([field, messages]) => [field, messages.length > 1 ? [messages.join(' ')] : messages]))

  return new ApiError(error.status, error.message, errors)
}
