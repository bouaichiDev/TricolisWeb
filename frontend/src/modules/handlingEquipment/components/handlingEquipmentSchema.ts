import { z } from 'zod'

export const NO_DEPOT = 'none'

const decimal = z
  .string()
  .refine((value) => value === '' || (!Number.isNaN(Number(value)) && Number(value) >= 0), 'validation.positiveNumber')

/** Contraintes reprises de `StoreHandlingEquipmentRequest`. */
export const handlingEquipmentSchema = z.object({
  code: z.string().min(1, 'validation.required').max(64, 'validation.max'),
  name: z.string().min(1, 'validation.required').max(150, 'validation.max'),
  handlingTypeId: z.string().min(1, 'validation.required'),
  agencyId: z.string(),
  depotId: z.string(),
  serialNumber: z.string().max(64, 'validation.max'),
  weightKg: z.string().regex(/^\d+$/, 'validation.positiveNumber'),
  occupiedVolumeM3: decimal,
  occupiedFloorM: decimal,
  status: z.string().min(1, 'validation.required'),
})

export type HandlingEquipmentFormValues = z.infer<typeof handlingEquipmentSchema>
