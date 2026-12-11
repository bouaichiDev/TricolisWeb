import { z } from 'zod'

/**
 * Une dimension facultative reste une chaîne jusqu'à l'envoi : un champ vide
 * veut dire « non renseigné » (`null`), pas zéro. Les bornes suivent les
 * colonnes SQL de `StoreVehicleRequest` / `StoreTrailerRequest`.
 */
const optional = (max: number, integer: boolean) =>
  z.string().refine((value) => {
    if (value.trim() === '') return true
    const number = Number(value)

    return !Number.isNaN(number) && number >= 0 && number <= max && (!integer || Number.isInteger(number))
  }, 'validation.dimension')

export const dimensionShape = {
  grossWeightKg: optional(4294967295, true),
  lengthM: optional(999.99, false),
  widthM: optional(99.99, false),
  heightM: optional(99.99, false),
  floorLengthM: optional(999.99, false),
}

export const optionalInteger = () => optional(4294967295, true)

export type DimensionKey = keyof typeof dimensionShape

export const DIMENSION_KEYS = Object.keys(dimensionShape) as DimensionKey[]

/** Texte de formulaire pour une valeur serveur éventuellement absente. */
export const asText = (value: number | string | null | undefined): string =>
  value === null || value === undefined ? '' : String(value)

/** Chaîne vide → `null`, sinon nombre. */
export const toNullableNumber = (value: string): number | null =>
  value.trim() === '' ? null : Number(value)
