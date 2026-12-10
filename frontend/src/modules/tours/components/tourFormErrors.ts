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
  if (!(error instanceof ApiError) || error.errors.tourDate === undefined) return error

  const { tourDate, ...others } = error.errors

  return new ApiError(error.status, error.message, {
    ...others,
    plannedStartAt: [...tourDate, ...(others.plannedStartAt ?? [])],
  })
}
