import { z } from 'zod'

import {
  asText,
  dimensionShape,
  optionalInteger,
  toNullableNumber,
} from '@/modules/trailers/components/dimensionSchema'
import { NO_COUPLING } from '@/modules/trailers/components/CouplingSelect'

import { homeDepotValue, NO_HOME_DEPOT } from '@/modules/resources/utils/homeDepot'

import type { Vehicle, VehiclePayload } from '../types/vehicle'

/** Sentinelle du choix « aucun » : Radix refuse une option de valeur vide. */
export const NONE = 'none'

/** Catégories de permis acceptées par `StoreVehicleRequest`. */
export const LICENSE_CATEGORIES = ['B', 'C1', 'C', 'CE', 'C1E', 'BE']

/**
 * Une capacité saisie reste une chaîne jusqu'au dernier moment.
 *
 * `z.coerce.number()` transformerait un champ laissé vide en `0` et
 * l'enregistrerait sans rien dire : un champ vide est une erreur, pas une
 * charge utile nulle.
 */
const capacity = (message: string) =>
  z
    .string()
    .min(1, 'validation.required')
    .refine((value) => !Number.isNaN(Number(value)) && Number(value) >= 0, message)

/** Contraintes reprises de `StoreVehicleRequest`. */
export const vehicleSchema = z.object({
  providerId: z.string(),
  vehicleTypeId: z.string().min(1, 'validation.required'),
  code: z.string().min(1, 'validation.required').max(64, 'validation.max'),
  registrationNumber: z.string().min(1, 'validation.required').max(32, 'validation.max'),
  payloadCapacity: capacity('validation.positiveNumber'),
  volumeCapacity: capacity('validation.positiveNumber'),
  palletCapacity: capacity('validation.positiveNumber'),
  status: z.string().min(1, 'validation.required'),
  startDepotId: z.string(),
  endDepotId: z.string(),
  licenseCategory: z.string(),
  couplingType: z.string(),
  axleWeightKg: optionalInteger(),
  ...dimensionShape,
})

export type VehicleFormValues = z.infer<typeof vehicleSchema>

export function vehicleDefaults(vehicle?: Vehicle, providerId?: string): VehicleFormValues {
  return {
    providerId: vehicle?.providerId ?? providerId ?? NONE,
    vehicleTypeId: vehicle?.vehicleTypeId ?? '',
    code: vehicle?.code ?? '',
    registrationNumber: vehicle?.registrationNumber ?? '',
    payloadCapacity: String(vehicle?.payloadCapacity ?? ''),
    volumeCapacity: String(vehicle?.volumeCapacity ?? ''),
    palletCapacity: String(vehicle?.palletCapacity ?? ''),
    status: vehicle?.status ?? 'active',
    startDepotId: vehicle?.startDepotId ?? NO_HOME_DEPOT,
    endDepotId: vehicle?.endDepotId ?? NO_HOME_DEPOT,
    licenseCategory: vehicle?.licenseCategory ?? NONE,
    couplingType: vehicle?.couplingType ?? NO_COUPLING,
    axleWeightKg: asText(vehicle?.axleWeightKg),
    grossWeightKg: asText(vehicle?.grossWeightKg),
    lengthM: asText(vehicle?.lengthM),
    widthM: asText(vehicle?.widthM),
    heightM: asText(vehicle?.heightM),
    floorLengthM: asText(vehicle?.floorLengthM),
  }
}

export function vehiclePayload(values: VehicleFormValues): VehiclePayload {
  return {
    ...values,
    providerId: values.providerId === NONE ? null : values.providerId,
    startDepotId: homeDepotValue(values.startDepotId),
    endDepotId: homeDepotValue(values.endDepotId),
    payloadCapacity: Number(values.payloadCapacity),
    volumeCapacity: Number(values.volumeCapacity),
    palletCapacity: Number(values.palletCapacity),
    licenseCategory: values.licenseCategory === NONE ? null : values.licenseCategory,
    couplingType:
      values.couplingType === NO_COUPLING ? null : (values.couplingType as VehiclePayload['couplingType']),
    axleWeightKg: toNullableNumber(values.axleWeightKg),
    grossWeightKg: toNullableNumber(values.grossWeightKg),
    lengthM: toNullableNumber(values.lengthM),
    widthM: toNullableNumber(values.widthM),
    heightM: toNullableNumber(values.heightM),
    floorLengthM: toNullableNumber(values.floorLengthM),
  }
}
